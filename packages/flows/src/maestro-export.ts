import { must } from '@appdyno/core';
import { FlowError, namesOf, type Flow, type FlowStep } from './format.js';
import { stepLine } from './flow-text.js';
import { commandsOf, unsupported, type Yaml } from './maestro.js';
import { OWN_LINE } from './maestro-body.js';
import { step } from './maestro-options.js';
import { Translator } from './maestro-translate.js';
import { isSecretName } from './maestro-words.js';

const scalar = (v: string | number | boolean) =>
  typeof v === 'string' ? JSON.stringify(v) : String(v);

/** One command at this indent; a map's values below it. JSON's strings are YAML's double-quoted ones. */
function write(value: Yaml, indent: string): string[] {
  if (typeof value !== 'object') return [`${indent}${scalar(value)}`];
  return Object.entries(value).flatMap(([k, v]) => {
    if (v === undefined) return [];
    return typeof v === 'object'
      ? [`${indent}${k}:`, ...write(v, `${indent}  `)]
      : [`${indent}${k}: ${scalar(v)}`];
  });
}

/** A step's commands as lines of YAML. */
const linesOf = (st: FlowStep) =>
  commandsOf(st).flatMap((c) => {
    if (typeof c === 'string') return [`- ${c}`];
    const [first, ...rest] = write(c, '  ');
    return [`- ${must(first, 'a command').trimStart()}`, ...rest];
  });

/** What an import reads in a file of these lines. */
const readBack = (app: string, commands: string[], head: string[] = []) =>
  new Translator(() =>
    [`appId: ${JSON.stringify(app)}`, ...head, '---', ...commands].join('\n'),
  ).bodyOf('/flow.yaml');

/** Whether a step's commands alone give the step back: else its own line stands above them, for an import. */
const saysAll = (app: string, st: FlowStep, lines: string[]) => {
  const { outs } = readBack(app, lines);
  return outs.length === 1 && outs.every((o) => 'step' in o && stepLine(o.step) === stepLine(st));
};

/** The names a flow declares, where an import would not declare the same ones from their use and their words. */
function declarations(flow: Flow): string[] {
  const used = new Set([
    ...namesOf(step('launch', { app: flow.app })),
    ...flow.steps.flatMap(namesOf),
  ]);
  const [params, secrets] = [true, false].map((plain) =>
    [...used].filter((n) => isSecretName(n) !== plain),
  );
  return params?.join() === flow.params.join() && secrets?.join() === flow.secrets.join()
    ? []
    : [...flow.params.map((n) => `param ${n}`), ...flow.secrets.map((n) => `secret ${n}`)];
}

/**
 * The flow as Maestro YAML, or a refusal naming every step it has no form for: an export that quietly
 * dropped a step would pass where the flow fails. Maestro's text is a whole-text match where ours also
 * takes a part of a label. What its commands do not say of a step stands above them as the step's own line, `# flow: …`,
 * which Maestro passes over and `importMaestro` reads, so that a flow exported and imported again is the same.
 */
export function toMaestro(flow: Flow): string {
  const { app, fresh } = flow;
  if (!app) throw new FlowError('Maestro YAML needs an app: add app to the flow', 0);
  // left out, the YAML would pass on a start the flow never had
  const broken = flow.setup || flow.teardown ? ['its setup and teardown have no form there'] : [];
  const lines = [
    `appId: ${JSON.stringify(app)}`,
    ...declarations(flow).map((l) => `${OWN_LINE}${l}`),
    ...(fresh === 'keep' ? [`${OWN_LINE}fresh keep`] : []),
    ...(flow.tags.length > 0 ? ['tags:', ...flow.tags.map((t) => `  - ${t}`)] : []),
    '---',
    ...(fresh === 'stop' ? [`${OWN_LINE}fresh stop`, '- stopApp'] : []),
    ...(fresh === 'clear' ? [`${OWN_LINE}fresh clear`, '- clearState'] : []),
  ];
  for (const [i, st] of flow.steps.entries()) {
    try {
      if (st.only) unsupported(`a step for ${st.only} alone has no checked form in Maestro YAML`);
      if (st.selector?.role && (st.selector.id || st.selector.text))
        lines.push(`# step ${i + 1}: role=${st.selector.role} left out, Maestro YAML has no role`);
      const commands = linesOf(st);
      if (!saysAll(app, st, commands)) lines.push(`${OWN_LINE}${stepLine(st)}`);
      lines.push(...commands);
    } catch (e) {
      broken.push(`step ${i + 1} (line ${st.line}, ${st.action}): ${(e as Error).message}`);
    }
  }
  if (broken.length > 0)
    throw new FlowError(`cannot export to Maestro YAML:\n${broken.join('\n')}`, 0);
  return `${lines.join('\n')}\n`;
}
