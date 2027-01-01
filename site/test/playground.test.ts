import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  JOB_IDS,
  SCREENS,
  STAGES,
  TOUCH,
  jobsOf,
  partsOf,
  stateAt,
  type Job,
} from '../src/components/playground/jobs.ts';
import { materialOf } from '../src/components/playground/material.ts';
import { playground } from '../src/i18n/playground/index.ts';
import { words } from '../src/i18n/index.ts';
import { LANGS } from '../src/site.ts';
import { ENDS } from '../src/verdict.ts';

const jobs = Object.fromEntries(
  LANGS.map((lang) => [lang, jobsOf(playground[lang], materialOf(lang))]),
) as Record<(typeof LANGS)[number], Job[]>;

test('every job ends in a verdict, one of those a finished job can come to, never in a word of its own', () => {
  for (const lang of LANGS)
    for (const job of jobs[lang]) {
      assert.ok(
        (ENDS as readonly string[]).includes(job.verdict),
        `${lang} ${job.id}: ${job.verdict}`,
      );
      assert.ok(words[lang].verdict[job.verdict], `${lang} has a word for ${job.verdict}`);
      assert.equal(job.steps.at(-1)?.stage, 'verdict', `${lang} ${job.id} ends at its result`);
      assert.ok(job.why.trim(), `${lang} ${job.id} says why`);
    }
});

test('a failing job comes to a verdict that says it failed, and a passing one to Passed', () => {
  const by = Object.fromEntries(jobs.en.map((job) => [job.id, job.verdict]));
  assert.deepEqual(by, {
    checkout: 'crash',
    record: 'expected',
    replay: 'passed',
    link: 'passed',
    push: 'passed',
    launch: 'inconclusive',
    network: 'passed',
    a11y: 'regression',
  });
});

test('a job tells its story in order, on screens the phone has', () => {
  for (const lang of LANGS)
    for (const job of jobs[lang]) {
      const order = job.steps.map((step) => STAGES.indexOf(step.stage));
      assert.deepEqual(
        order,
        [...order].sort((a, b) => a - b),
        `${lang} ${job.id} goes back`,
      );
      for (const screen of [job.start, ...job.steps.flatMap((step) => step.screen ?? [])])
        assert.ok((SCREENS as readonly string[]).includes(screen), `${lang} ${job.id}: ${screen}`);
    }
});

test('both languages have the same jobs, the same steps and the same calls', () => {
  assert.deepEqual(
    jobs.en.map((job) => job.id),
    [...JOB_IDS],
  );
  const calls = (list: Job[]) =>
    list.map((job) => [
      job.id,
      job.verdict,
      job.kind,
      job.steps.length,
      job.steps
        .flatMap((s) => s.lines ?? [])
        .filter((l) => l.kind === 'call')
        .map((l) => l.text),
    ]);
  assert.deepEqual(calls(jobs.tr), calls(jobs.en));
});

test('no line is markup, and only the recording shows a time', () => {
  for (const lang of LANGS)
    for (const job of jobs[lang])
      for (const line of job.steps.flatMap((step) => step.lines ?? [])) {
        // a placeholder, as <simulator id>, is words: the page writes every line as text
        assert.doesNotMatch(
          `${line.text} ${line.args ?? ''}`,
          /<\/?(a|b|br|code|div|img|p|script|span)\b/i,
          `${lang} ${job.id}`,
        );
        if (line.ms !== undefined)
          assert.equal(job.kind, 'recording', `${lang} ${job.id} shows a time`);
      }
});

test('the checkout plays the recorded calls, ending on the tap that took the app down', () => {
  const calls = jobs.en[0]?.steps.flatMap((step) => step.lines ?? []).filter((line) => line.ms);
  assert.equal(calls?.at(-1)?.args, '{"selector":{"text":"Place order"}}');
  assert.equal(calls?.length, 8);
});

test('a tap is seen on the screen it is made on: its call before it, what came of it after', () => {
  const place = jobs.en[0]?.steps.find((step) => step.tap === 'Place order');
  assert.ok(place);
  const { before, after } = partsOf(place);
  assert.deepEqual(
    before.map((line) => line.kind),
    ['call'],
  );
  assert.deepEqual(
    after.map((line) => line.kind),
    ['bad'],
  );
  // a step with no tap has nothing to wait for
  const open = jobs.en[0]?.steps.find((step) => step.stage === 'evidence');
  assert.deepEqual(partsOf(open ?? { stage: 'open' }).after, []);
  // and no step is over before its touch has been seen
  for (const job of jobs.en)
    for (const step of job.steps)
      if (step.tap) assert.ok((step.wait ?? 0) >= TOUCH + 200, `${job.id}: ${step.tap}`);
});

test('the phone can be put at any step, as the steps before it left it', () => {
  const [checkout] = jobs.en;
  assert.ok(checkout);
  const end = checkout.steps.length;
  assert.deepEqual(stateAt(checkout, 0), {
    screen: 'catalog',
    count: 0,
    banner: false,
    flag: false,
  });
  // three bags are in the cart when Place order takes the app down
  const dead = checkout.steps.findIndex((step) => step.tap === 'Place order');
  assert.equal(stateAt(checkout, dead).count, 3);
  assert.equal(stateAt(checkout, dead).screen, 'checkout');
  assert.equal(stateAt(checkout, dead + 1).screen, 'quit');
  assert.equal(stateAt(checkout, end).screen, 'quit');
  // a banner comes and goes, and an element stays marked to the end
  const push = jobs.en.find((job) => job.id === 'push');
  const a11y = jobs.en.find((job) => job.id === 'a11y');
  assert.ok(push && a11y);
  assert.ok(push.steps.some((_, i) => stateAt(push, i).banner));
  assert.ok(stateAt(a11y, a11y.steps.length).flag);
});
