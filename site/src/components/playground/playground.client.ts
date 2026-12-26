import { ENDS } from '../../verdict.ts';
import { BROKE, HOP } from '../mascot/signals.ts';
import { msIn } from '../shop/price.ts';
import { TOUCH, partsOf, type Job, type Line, type Step } from './jobs.ts';

/**
 * Plays a job of the playground: each step writes its lines, moves the phone, and marks where the story is. A job
 * ends in its own verdict, said in a glyph and a word; nothing ever says "done" after a failure.
 */

type Said = {
  verdict: Record<string, string>;
  kinds: Record<Job['kind'], string>;
  sources: Record<Job['kind'], string>;
  controls: Record<string, string>;
};
const data = document.getElementById('jobs');
const panel = document.querySelector<HTMLElement>('[data-panel]');
if (data && panel) {
  const {
    jobs,
    said,
    next: nextWord,
  } = JSON.parse(data.textContent ?? '{}') as {
    jobs: Job[];
    said: Said;
    next: string;
  };
  const $ = <T extends Element = HTMLElement>(selector: string) => panel.querySelector<T>(selector);
  const phone = $('[data-phone]');
  const log = $('[data-log]');
  const prompt = $('[data-prompt-bar]');
  const verdict = $('#verdict');
  const why = $('[data-why]');
  const now = $('[data-now]');
  const end = $('[data-end]');
  const play = $<HTMLButtonElement>('[data-play]');
  const stepButton = $<HTMLButtonElement>('[data-step]');
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-tabs] [role=tab]')];

  let job = jobs[0] as Job;
  let at = 0;
  let playing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** What the app answers to the touch now on its screen, until it has. */
  let answer: (() => void) | undefined;
  let answering: ReturnType<typeof setTimeout> | undefined;

  const setVerdict = (state: string) => {
    // the page's own data names the state, and only a state it draws goes into a link
    if (!verdict || ![...ENDS, 'running', 'idle'].includes(state)) return;
    verdict.dataset['state'] = state;
    verdict.querySelector('use')?.setAttribute('href', `#v-${state}`);
    const word = verdict.querySelector('.word');
    if (word) word.textContent = said.verdict[state] ?? state;
  };

  const lineOf = (line: Line) => {
    const p = document.createElement('p');
    p.className = line.kind;
    if (line.kind === 'call') {
      const tool = document.createElement('b');
      tool.textContent = line.text;
      p.append(tool, ` ${line.args ?? ''}`);
      if (line.ms) {
        const ms = document.createElement('span');
        ms.className = 'ms';
        ms.textContent = msIn(line.ms, document.documentElement.lang);
        p.append(ms);
      }
    } else p.textContent = line.kind === 'ask' ? `› ${line.text}` : line.text;
    return p;
  };

  const counts = (count: number) => {
    for (const el of phone?.querySelectorAll('[data-count]') ?? []) el.textContent = String(count);
  };

  const untouch = () => {
    for (const el of phone?.querySelectorAll('[data-touched]') ?? [])
      el.removeAttribute('data-touched');
  };
  const touch = (words: string) => {
    untouch();
    const at = [...(phone?.querySelectorAll<HTMLElement>('[data-tap]') ?? [])].find(
      (el) => el.dataset['tap'] === words && el.offsetParent !== null,
    );
    if (at) at.dataset['touched'] = '';
  };
  /** The touch's answer at once, where the next step will not wait for it. */
  const settle = () => {
    clearTimeout(answering);
    const now = answer;
    answer = undefined;
    now?.();
  };

  // a stage this job never takes is struck out; one passed is ticked; the one the last step was in is current
  const mark = () => {
    const used = new Set(job.steps.map((s) => s.stage));
    const reached = new Set(job.steps.slice(0, at).map((s) => s.stage));
    const current = at < job.steps.length ? job.steps[at - 1]?.stage : undefined;
    for (const li of panel.querySelectorAll<HTMLElement>('[data-stages] li')) {
      const stage = li.dataset['stage'] as Step['stage'];
      li.toggleAttribute('data-off', !used.has(stage));
      li.toggleAttribute('data-done', reached.has(stage) && stage !== current);
      if (stage === current) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    }
  };

  const write = (lines: Line[]) => {
    // what was asked stands over the log already: asking it lights it
    for (const line of lines)
      if (line.kind === 'ask') prompt?.setAttribute('data-sent', '');
      else log?.append(lineOf(line));
    // the log follows its last line inside itself, never moving the page
    if (log) log.scrollTop = log.scrollHeight;
    // and over the phone, where the log is out of sight, its last line stands alone
    const last = lines.findLast((line) => line.kind !== 'ask');
    if (last) now?.replaceChildren(lineOf(last));
  };

  const apply = (step: Step) => {
    const { before, after } = partsOf(step);
    write(before);
    const come = () => {
      untouch();
      if (step.screen && phone) phone.dataset['screen'] = step.screen;
      if (step.count !== undefined) counts(step.count);
      if (step.banner !== undefined) phone?.toggleAttribute('data-banner-on', step.banner);
      if (step.flag !== undefined) phone?.toggleAttribute('data-flagged', step.flag);
      write(after);
      if (step.screen === 'quit') document.dispatchEvent(new CustomEvent(BROKE));
    };
    if (!step.tap) return come();
    // the finger is seen on the screen it touches, and then the app answers
    touch(step.tap);
    answer = come;
    answering = setTimeout(settle, TOUCH);
  };

  const showPlay = () => {
    if (!play) return;
    const ended = at >= job.steps.length;
    const word = playing ? 'pause' : ended ? 'replay' : at ? 'resume' : 'play';
    play.textContent = said.controls[word] ?? '';
    if (stepButton) stepButton.disabled = ended;
  };

  const finish = () => {
    playing = false;
    setVerdict(job.verdict);
    if (why) why.textContent = job.why;
    end?.removeAttribute('hidden');
    // it takes its room from the log, whose last line stays in sight
    if (log) log.scrollTop = log.scrollHeight;
    if (job.verdict === 'passed') document.dispatchEvent(new CustomEvent(HOP));
    const i = jobs.indexOf(job);
    const after = jobs[i + 1];
    const link = $<HTMLAnchorElement>('[data-next-link]');
    if (!link) return;
    link.hidden = !after;
    link.hash = after?.id ?? '';
    link.textContent = `${nextWord}: ${after?.name ?? ''}`;
  };

  const advance = () => {
    const step = job.steps[at];
    if (!step) return;
    settle();
    setVerdict('running');
    apply(step);
    at += 1;
    mark();
    if (at >= job.steps.length) finish();
    showPlay();
  };

  // each step stands its own time before the next
  const tick = () => {
    if (!playing) return;
    const step = job.steps[at];
    advance();
    if (playing && at < job.steps.length) timer = setTimeout(tick, step?.wait ?? 900);
  };

  const stop = () => {
    playing = false;
    clearTimeout(timer);
    showPlay();
  };

  const reset = () => {
    stop();
    clearTimeout(answering);
    answer = undefined;
    untouch();
    at = 0;
    log?.replaceChildren();
    now?.replaceChildren();
    prompt?.removeAttribute('data-sent');
    if (phone) {
      phone.dataset['screen'] = job.start;
      phone.removeAttribute('data-banner-on');
      phone.removeAttribute('data-flagged');
    }
    counts(0);
    setVerdict('idle');
    if (why) why.textContent = '';
    end?.setAttribute('hidden', '');
    mark();
    showPlay();
  };

  const choose = (id: string, focus = false) => {
    const found = jobs.find((j) => j.id === id);
    if (!found) return;
    job = found;
    for (const tab of tabs) {
      const on = tab.dataset['job'] === id;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on) {
        panel.setAttribute('aria-labelledby', tab.id);
        if (focus) tab.focus();
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
    // said beside the verdict, and again under the counter, where it is said in full
    for (const kind of document.querySelectorAll<HTMLElement>('[data-kind]')) {
      kind.dataset['kind'] = job.kind;
      kind.textContent = said.kinds[job.kind];
    }
    const source = document.querySelector('[data-source]');
    if (source) source.textContent = said.sources[job.kind];
    const prompt = $('[data-prompt]');
    if (prompt) prompt.textContent = job.prompt;
    const copy = $<HTMLButtonElement>('[data-prompt-copy]');
    if (copy) copy.dataset['copy'] = job.prompt;
    const test = $<HTMLDetailsElement>('[data-test]');
    if (test) {
      test.hidden = !job.test;
      test.open = false;
      const file = $('[data-test-file]');
      const lines = $('[data-test-lines]');
      if (file) file.textContent = job.test?.file ?? '';
      if (lines) lines.textContent = job.test?.lines.join('\n') ?? '';
    }
    reset();
  };

  play?.addEventListener('click', () => {
    if (playing) return stop();
    if (at >= job.steps.length) reset();
    playing = true;
    tick();
  });
  stepButton?.addEventListener('click', () => {
    stop();
    advance();
  });
  $('[data-again]')?.addEventListener('click', reset);

  // the tabs: arrows move between them, as a tab list's do, and the address keeps the job
  document.querySelector('[data-tabs]')?.addEventListener('click', (event) => {
    const tab =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('[role=tab]')
        : null;
    if (!tab?.dataset['job']) return;
    history.replaceState(null, '', `#${tab.dataset['job']}`);
    choose(tab.dataset['job']);
  });
  document.querySelector('[data-tabs]')?.addEventListener('keydown', (event) => {
    const key = (event as KeyboardEvent).key;
    const i = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[key];
    if (to === undefined) return;
    event.preventDefault();
    const tab = tabs[(to + tabs.length) % tabs.length];
    if (!tab?.dataset['job']) return;
    history.replaceState(null, '', `#${tab.dataset['job']}`);
    choose(tab.dataset['job'], true);
  });
  addEventListener('hashchange', () => choose(location.hash.slice(1)));

  choose(jobs.some((j) => j.id === location.hash.slice(1)) ? location.hash.slice(1) : job.id);
}
