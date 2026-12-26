import { z } from 'zod';

/**
 * What a fault sweep makes of each endpoint a file's clean go called, a go of the file each: a server's error, no
 * network, no answer in time, and the clean answer with its JSON body cut.
 */
export const FAULTS = ['500', 'offline', 'timeout', 'cut-json'] as const;
export type Fault = (typeof FAULTS)[number];

/**
 * What a go with a fault came to, against the file's clean go. Broken: the app died, a screen did not settle, the
 * screen listed nothing, or the step that called the endpoint changed nothing on it and nothing showed the failure.
 * Else the failure was shown, by an alert, a dialog, an id or an error's words; the flow failed with no error shown; the flow
 * held; or the go could not run, or ran and the app never asked for the endpoint, so that no fault happened.
 */
export const FAULT_OUTCOMES = [
  'crash',
  'stuck',
  'blank',
  'unchanged',
  'handled',
  'no error shown',
  'held',
  'not run',
] as const;
export type FaultOutcome = (typeof FAULT_OUTCOMES)[number];

/** The outcomes that fail a fault's case, and with it the run: what a person would call a broken screen. */
export const BROKEN: ReadonlySet<FaultOutcome> = new Set(['crash', 'stuck', 'blank', 'unchanged']);

/** A fault's case: the endpoint, the fault and the rule it ran with, and what came of it. */
export const FaultCase = z.object({
  /** As `GET api.example.com/v1/items/{id}`. */
  endpoint: z.string(),
  kind: z.enum(FAULTS),
  /** The rule the go ran with, as a mock step's words after `mock`: what it answered, and with which headers. */
  rule: z.string(),
  outcome: z.enum(FAULT_OUTCOMES),
  /** The step it came at: the one that did not settle or changed nothing, or the one that failed. */
  step: z.number().int().optional(),
  /**
   * What the screen showed of the failure: an alert's or a dialog's words, or a line with an error's, and the button that
   * asks again; or, where none is known as a failure's, what the clean go's screens never had. Of a go that is `not run`
   * though its flow ran, why no fault happened.
   */
  shows: z.string().optional(),
});
export type FaultCase = z.infer<typeof FaultCase>;

/** An outcome as the table says it: a broken one in capitals, as a failure is. */
const said = (f: FaultCase) =>
  `${BROKEN.has(f.outcome) ? f.outcome.toUpperCase() : f.outcome}${f.step === undefined ? '' : ` at step ${f.step}`}${f.shows ? `: ${f.shows}` : ''}`;

/** A go's file as the run names it: its case's label, the fault and the endpoint after the `@` taken off. */
const fileOf = (label: string, f: FaultCase) => {
  const after = `@${f.kind} ${f.endpoint}`;
  return label.endsWith(after) ? label.slice(0, -after.length) : label;
};

/**
 * The sweep's table, a line each endpoint and fault of each file, in the order they ran: what came of it, and for a
 * broken one the picture of its screen where the go left one. None where the run swept nothing.
 */
export function faultLines(
  cases: readonly {
    device: string;
    label: string;
    fault?: FaultCase | undefined;
    attempts: readonly { evidence: { shot?: string | undefined } }[];
  }[],
) {
  const swept = cases.flatMap((c) => (c.fault ? [{ ...c, f: c.fault }] : []));
  if (swept.length === 0) return [];
  const broken = swept.filter(({ f }) => BROKEN.has(f.outcome)).length;
  // apart from those that showed it: that nothing broke says nothing of whether a person was told
  const untold = swept.filter(({ f }) => f.outcome === 'no error shown').length;
  // and from those that held: a fault that never happened says nothing of the app
  const unrun = swept.filter(({ f }) => f.outcome === 'not run').length;
  const rows = swept.map(({ label, f, attempts }) => {
    const shot = BROKEN.has(f.outcome) ? attempts.at(-1)?.evidence.shot : undefined;
    return [fileOf(label, f), f.endpoint, f.kind, `${said(f)}${shot ? `, ${shot}` : ''}`];
  });
  const files = new Set(swept.map(({ device, label, f }) => `${device} ${fileOf(label, f)}`)).size;
  const widths = [0, 1, 2].map((i) => Math.max(...rows.map((r) => r[i]?.length ?? 0)));
  return [
    `faults: ${swept.length} goes on ${files} ${files === 1 ? 'file' : 'files'}, ${broken} broken${untold ? `, ${untold} with no error shown` : ''}${unrun ? `, ${unrun} not run` : ''}`,
    ...rows.map(
      (r) =>
        `  ${r
          .map((x, i) => (i < 3 ? x.padEnd(widths[i] ?? 0) : x))
          .join('  ')
          .trimEnd()}`,
    ),
  ];
}
