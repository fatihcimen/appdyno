import { WHOLE_RUN, type Finding, type GateAnswer } from './answer.js';
import { MIN_BASELINE_RUNS, MIN_SAMPLES } from './compare.js';
import { deviceLabel, deviceName, when } from './dashboard/format.js';
import { KEEP_BASELINE, NEW_BASELINE, type GateStatus } from './outcome.js';
import { stepName } from './record.js';
import { comparisonLine } from './report.js';

/** Said wherever a virtual device's numbers are: the page's words, and a comment's. */
export const VIRTUAL_IS_RELATIVE =
  'Numbers from an emulator or simulator are relative to this Mac; real frame rates, frozen frames, hitches and energy need a phone.';

const STATUS: Record<GateStatus, string> = {
  regression: 'regression',
  'over-budget': 'over budget',
  noisy: 'noisy, measure again',
  refused: 'not comparable',
  'steps-changed': 'steps changed',
  'few-samples': 'too little to call',
  'no-baseline': 'no baseline yet',
  clear: 'no regression',
};

/** What would decide what the gate could not, said beside it wherever its answer goes. */
const TO_DECIDE: Partial<Record<GateStatus, string>> = {
  noisy: `measure again once this Mac and the device are quiet, with more repeats; where the baseline's runs disagree, take one of runs that agree: ${NEW_BASELINE}`,
  'few-samples': `measure more: ${MIN_SAMPLES} samples a side, against a baseline of ${MIN_BASELINE_RUNS} runs`,
  refused: `measure the build the baseline was measured on, or take a new baseline: ${NEW_BASELINE}`,
  'steps-changed': `name the steps you gate on with as=, then take a new baseline: ${NEW_BASELINE}`,
  'no-baseline': `keep a baseline: ${KEEP_BASELINE}`,
};

/** One fact of an answer: text, Markdown and the page each set these their own way, and hold nothing else. */
export type Row = { label: string; text: string };

const findingRows = (f: Finding): Row[] => [
  ...(f.place === WHOLE_RUN ? [] : [{ label: 'Step', text: stepName(f.place) }]),
  ...f.worse.map((c) => ({ label: 'What got worse', text: comparisonLine(c) })),
  { label: 'How sure', text: f.sure },
  ...f.causes.map((c, i) => ({ label: i ? 'Also' : 'Likeliest cause', text: c.says })),
  ...f.evidence.map((text) => ({ label: 'Evidence', text })),
  ...f.cannot.map((text) => ({ label: 'Cannot say', text })),
];

export const answerTitle = (a: GateAnswer) =>
  `${STATUS[a.status]}: ${a.app}, ${a.scenario}, ${deviceLabel(deviceName(a.deviceClass, a.device?.model))}`;

/** All an answer says, in order. */
export const answerRows = (a: GateAnswer): Row[] => [
  ...a.findings.flatMap(findingRows),
  ...a.notes.map((text) => ({ label: 'Note', text })),
  ...[TO_DECIDE[a.status]].flatMap((text) => (text ? [{ label: 'To decide', text }] : [])),
  ...(a.baseline
    ? [
        {
          label: 'Against',
          text: `${a.baseline.runs} baseline runs, ${when(a.baseline.from)} to ${when(a.baseline.to)}`,
        },
      ]
    : []),
  { label: 'Run', text: a.at ? `${a.run}, ${when(a.at)}` : a.run },
  ...(a.device?.virtual ? [{ label: 'Relative', text: VIRTUAL_IS_RELATIVE }] : []),
];

export const answerText = (a: GateAnswer) =>
  [answerTitle(a), ...answerRows(a).map((r) => `  ${r.label.toLowerCase()}: ${r.text}`)].join('\n');

/**
 * All Markdown would act on, as a symbol or a step comes from the app under test and a comment is posted as it is: a
 * pull request can name a function anything, and an `@name` in a comment notifies that person.
 */
const plain = (s: string) => s.replace(/\s+/g, ' ').replace(/[\\`*_{}[\]()#+\-.!|<>~@&]/g, '\\$&');

export const answerMarkdown = (a: GateAnswer) =>
  [
    `### ${plain(answerTitle(a))}`,
    '',
    ...answerRows(a).map((r) => `- **${r.label}:** ${plain(r.text)}`),
  ].join('\n');
