import { parseFlow, type Flow, type FlowSelector, type FlowStep } from './format.js';
import { SPECS, type Spec } from './specs.js';
import { FlowError, quote, show } from './tokens.js';

/** A flow as its file is written: `parseFlow` reads back what these write. */

/** Words a file has bare where they can be: a typed text or a URL is always quoted, so it never reads as a word. */
const BARE_WORDS = new Set(['key', 'direction', 'name', 'value', 'type']);

/** A selector as a flow's file has it. */
const selectorWords = (s: FlowSelector | undefined) => [
  ...(s?.id !== undefined ? [`id=${show(s.id)}`] : []),
  ...(s?.role !== undefined ? [`role=${show(s.role)}`] : []),
  ...(s?.text !== undefined ? [`text=${quote(s.text)}`] : []),
  ...(s?.index !== undefined ? [`index=${s.index}`] : []),
];

export const selectorLine = (s: FlowSelector) => selectorWords(s).join(' ');

/** One step as its line. */
export function stepLine(st: FlowStep): string {
  const spec: Spec = SPECS[st.action];
  const words = (spec.words ?? []).flatMap((w): (string | number | boolean)[] => {
    const name = w.replace('?', '');
    const v = st.args[name];
    // a list is never a word
    if (v === undefined || Array.isArray(v)) return [];
    return typeof v === 'string' ? [BARE_WORDS.has(name) ? show(v) : quote(v)] : [v];
  });
  const named = new Set((spec.words ?? []).map((w) => w.replace('?', '')));
  const rest = Object.entries(st.args)
    .filter(([k]) => !named.has(k))
    .flatMap(([k, v]) => {
      if (Array.isArray(v)) return v.map((x) => `${k}=${show(x)}`);
      if (typeof v === 'boolean') return v ? k : `${k}=false`;
      return typeof v === 'number' ? `${k}=${v}` : `${k}=${show(v)}`;
    });
  const selector = selectorWords(st.selector);
  const only = st.only ? ['only', st.only] : [];
  // a name the parser refuses goes in as one token, for its refusal to say it whole
  const id = st.id ? [`as=${show(st.id)}`] : [];
  return [
    ...only,
    st.action,
    ...words,
    ...selector,
    ...rest,
    ...id,
    ...st.flags.map((f) => `!${f}`),
  ].join(' ');
}

/** The lines a flow's file begins with, before its steps. */
export const headLines = (flow: Omit<Flow, 'steps'>) => [
  ...(flow.app ? [`app ${show(flow.app)}`] : []),
  ...(flow.tags.length > 0 ? [`tag ${flow.tags.join(' ')}`] : []),
  ...flow.params.map((p) => `param ${p}`),
  ...flow.secrets.map((p) => `secret ${p}`),
  ...(flow.fresh ? [`fresh ${flow.fresh}`] : []),
  ...(flow.setupFile ? [`setup ${show(flow.setupFile)}`] : []),
  ...(flow.teardownFile ? [`teardown ${show(flow.teardownFile)}`] : []),
];

/** A flow as its file; `parseFlow` reads it back. */
export const flowText = (flow: Flow) => {
  const head = headLines(flow);
  return [...head, ...(head.length > 0 ? [''] : []), ...flow.steps.map(stepLine), ''].join('\n');
};

/**
 * A flow's text with its step at `at` (from 0) named `as=<name>`, or its name taken off for an empty one: that line is
 * written anew and every other kept as it was. What the parser refuses of it, a name that is no name or a step that
 * takes none, throws as the parser says it.
 */
export function nameStep(text: string, at: number, name: string): string {
  const step = parseFlow(text).steps[at];
  if (!step) throw new FlowError(`there is no step ${at + 1}`, 0);
  const lines = text.split('\n');
  const raw = lines[step.line - 1] ?? '';
  // a step of an `only` block takes its platform from the block, not its own line
  const { only, ...rest } = step;
  const own = /^\s*only\b/.test(raw) ? { only } : {};
  const line = stepLine({ ...rest, ...own, id: name || undefined });
  lines[step.line - 1] = `${/^\s*/.exec(raw)?.[0] ?? ''}${line}${raw.endsWith('\r') ? '\r' : ''}`;
  const named = lines.join('\n');
  parseFlow(named);
  return named;
}
