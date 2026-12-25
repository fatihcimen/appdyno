import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { answerOf, type GateAnswer } from './answer.js';
import { answerMarkdown } from './answer-text.js';
import { OUTCOME_OF, STATUSES, statusOf, type GateStatus, type Outcome } from './outcome.js';
import { reportKey } from './report.js';
import {
  latestRuns,
  loadAnswer,
  loadBaseline,
  loadBudgets,
  runKeys,
  type RunKey,
} from './store.js';

/** A pull request's comment holds 65,536 characters at most, and the body is cut well under it. */
const MOST_CHARACTERS = 60_000;

/**
 * Each key's newest run as the gate reads it, with what `perf why` kept of that very run. A release's gate, `minSamples`,
 * goes by what was kept where it comes to the same. No device is touched.
 */
export async function gateAnswers(
  dir: string,
  projectDir: string,
  filter: Partial<RunKey> = {},
  minSamples?: number,
): Promise<GateAnswer[]> {
  const rules = await loadBudgets(projectDir);
  const answers: GateAnswer[] = [];
  for (const key of await runKeys(dir, filter)) {
    const [run = []] = await latestRuns(dir, key);
    const baseline = await loadBaseline(projectDir, key);
    const report = reportKey(key, [run], baseline, rules, minSamples);
    const kept = await loadAnswer(dir, key);
    const speaks =
      kept?.run === report.run && (minSamples === undefined || kept.status === statusOf(report));
    answers.push(speaks ? kept : answerOf(report, run, baseline));
  }
  return answers.toSorted((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status));
}

const outcomeOfAnswer = (a: GateAnswer) => OUTCOME_OF[a.status];

/** Only what the gate called reads as called: a run under noise or with no baseline is no pass, here of all places. */
const headline = (answers: GateAnswer[]) => {
  const all = answers.length;
  const of = (n: number) => `${n} of ${all} ${all === 1 ? 'scenario' : 'scenarios'}`;
  const count = (status: GateStatus) => answers.filter((a) => a.status === status).length;
  const open = answers.filter((a) => outcomeOfAnswer(a) === 'inconclusive').length;
  if (all === 0) return 'no measured run';
  const worse = count('regression')
    ? `${of(count('regression'))} got worse`
    : count('over-budget')
      ? `${of(count('over-budget'))} over budget`
      : undefined;
  if (worse) return open ? `${worse}; ${open} could not be decided` : worse;
  return open
    ? `${of(open)} could not be decided`
    : `no regression in ${all} ${all === 1 ? 'scenario' : 'scenarios'}`;
};

const UNDECIDED = `## Could not decide

Neither slower nor a pass: each says why, and what would decide it.`;

/**
 * A pull request's comment as Markdown: what got worse first, and what the gate could not decide under a heading of its
 * own, as it is neither. Every word that comes from the app is escaped by `answerMarkdown`.
 */
export function commentOf(answers: GateAnswer[]): string {
  const part = (o: Outcome) => answers.filter((a) => outcomeOfAnswer(a) === o).map(answerMarkdown);
  const open = part('inconclusive');
  const body = [
    `## appdyno: ${headline(answers)}`,
    ...part('regression'),
    ...part('pass'),
    ...(open.length ? [UNDECIDED, ...open] : []),
  ].join('\n\n');
  return body.length <= MOST_CHARACTERS
    ? `${body}\n`
    : `${body.slice(0, MOST_CHARACTERS)}\n\nCut here: the kept answers hold the rest.\n`;
}

/** The comment as a file: posting it is the job of whoever runs this, with their own token. */
export async function writeComment(
  dir: string,
  projectDir: string,
  file: string,
  filter: Partial<RunKey> = {},
  minSamples?: number,
) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, commentOf(await gateAnswers(dir, projectDir, filter, minSamples)));
  return file;
}
