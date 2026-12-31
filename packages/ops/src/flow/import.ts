import { asArgs } from '@appdyno/core';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import {
  EVERYWHERE,
  FlowError,
  importMaestro,
  type ImportNote,
  type MaestroImport,
} from '@appdyno/flows';
import { redact, type Policy } from '../policy.js';
import { reply, ToolError } from '../tool.js';
import { inside, readInside, writeNew } from '../writes.js';
import { stepsOf } from './shared.js';
import { sharedBy } from './test-plan.js';

const YAML = /\.ya?ml$/i;
/** No test is as long: a lock file or a dump of a database that ends in .yaml is not read whole. */
const MOST_BYTES = 2_000_000;
/** Where the answer stops naming places of one difference: each is in its flow too, as a comment. */
const MOST_PLACES = 12;
/** The flows' own text in an answer that writes none, up to what a person or a model would read of it. */
const MOST_SHOWN = 20_000;

const NOT_ONE =
  'a Maestro flow is a .yaml file that begins with appId: and has its commands after a line of ---';

/** The Maestro files a word names: one, or every .yaml under a folder but what a project's tools put there. */
function yamlFiles(policy: Policy, named: string): { folder: string; files: string[] } {
  const at = resolve(named);
  if (!statSync(readInside(policy, at)).isDirectory()) {
    if (!YAML.test(at))
      throw new ToolError(
        `import reads a .yaml file, or a folder of them: ${named}`,
        'INVALID_ARGUMENT',
      );
    return { folder: resolve(at, '..'), files: [at] };
  }
  const files = (readdirSync(at, { recursive: true }) as string[])
    .filter((f) => YAML.test(f) && !/(^|[\\/])(node_modules|\.git)[\\/]/.test(f))
    .sort()
    .map((f) => join(at, f));
  return { folder: at, files };
}

/** A file's text where `policy` reads, its real path checked first; what keeps it from being read, as a flow's note says it. */
const reader = (policy: Policy) => (path: string) => {
  let real: string;
  try {
    real = readInside(policy, path);
  } catch (e) {
    if (e instanceof ToolError && e.code === 'POLICY_DENIED')
      throw new FlowError('it is outside the folders a tool reads in', 0);
    throw e;
  }
  const at = statSync(real);
  // a pipe or a device has no size and no end
  if (!at.isFile()) throw new FlowError('it is no file', 0);
  if (at.size > MOST_BYTES) throw new FlowError('it is larger than 2 MB', 0);
  return readFileSync(real, 'utf8');
};

/** Refuses to hand out a flow that holds a listed secret as it is, named as a recording names it, never by its value. */
function refuseHeld({ flows }: MaestroImport, secrets: string[]) {
  for (const { from, text } of flows) {
    const i = secrets.findIndex(
      (s) => s !== '' && (text.includes(s) || text.includes(JSON.stringify(s).slice(1, -1))),
    );
    if (i < 0) continue;
    const name = `SECRET_${i + 1}`;
    throw new ToolError(
      `${from} holds a listed secret, ${name}, as it is: an import would write it in the clear`,
      'INVALID_ARGUMENT',
      `write \${${name}} in its place there: the flow then declares secret ${name}, and a run takes its value from params or envFile`,
    );
  }
}

/** Writes each flow, and where one cannot be, puts back what stood there: half a folder is no import of it. */
function writeAll(flows: MaestroImport['flows'], overwrite: boolean | undefined) {
  const before: { to: string; was: Buffer | undefined }[] = [];
  try {
    for (const { to, text } of flows) {
      const was = existsSync(to) && statSync(to).isFile() ? readFileSync(to) : undefined;
      if (was) before.push({ to, was });
      writeNew(to, text, overwrite);
      if (!was) before.push({ to, was });
    }
  } catch (e) {
    for (const { to, was } of before)
      if (was) writeFileSync(to, was);
      else rmSync(to, { force: true });
    throw e;
  }
}

/**
 * Maestro's flows as `.flow` files. With `to`, written there in the folders they stood in, all of them or none; without,
 * only made. What is there stays unless `overwrite`.
 */
export function importFlows(
  policy: Policy,
  o: { file: string; to?: string | undefined; overwrite?: boolean | undefined },
): MaestroImport & { base: string } {
  const { folder, files } = yamlFiles(policy, o.file);
  if (files.length === 0) throw new ToolError(`no .yaml file in ${o.file}`, 'NOT_FOUND', NOT_ONE);
  const made = importMaestro({ folder, files, read: reader(policy) });
  if (made.flows.length === 0) {
    const [no] = made.refused;
    throw new ToolError(
      redact(
        policy,
        no
          ? `${no.file}: ${no.why}`
          : files.length === 1
            ? `${files[0] ?? ''}: ${made.skipped[0]?.why ?? 'not a Maestro flow'}`
            : `no Maestro flow in ${o.file}, of ${files.length} .yaml files`,
      ),
      files.length === 1 ? 'INVALID_ARGUMENT' : 'NOT_FOUND',
      no ? undefined : NOT_ONE,
    );
  }
  refuseHeld(made, policy.secrets);
  // a file they run may stand beside the folder named: all keep their places to one another
  const base = sharedBy([join(folder, '_'), ...made.flows.map((f) => f.from)]);
  if (o.to === undefined) return { ...made, base };
  const to = resolve(o.to);
  const flows = made.flows.map((f) => ({
    ...f,
    to: inside(policy, join(to, relative(base, f.to))),
  }));
  const there = flows.filter((f) => existsSync(f.to));
  if (there.length > 0 && !o.overwrite)
    throw new ToolError(
      `${there[0]?.to ?? ''} exists${there.length > 1 ? `, and ${there.length - 1} more` : ''}: ${asArgs({ overwrite: true })} replaces ${there.length > 1 ? 'them' : 'it'}`,
      'INVALID_ARGUMENT',
      'nothing was written; to names another folder',
    );
  writeAll(flows, o.overwrite);
  return { ...made, flows, base };
}

/** What is said of several commands alike, once, with every place under it. */
function grouped(notes: ImportNote[], placeOf: (file: string) => string): string[] {
  const groups = new Map<string, string[]>();
  for (const { command, why, instead, file, line } of notes) {
    const said = `${command}: ${why}${instead ? `. Instead: ${instead}` : ''}`;
    groups.set(said, [...(groups.get(said) ?? []), `${placeOf(file)}:${line}`]);
  }
  return [...groups]
    .sort(([, a], [, b]) => b.length - a.length)
    .flatMap(([said, places]) => {
      const more = places.length - MOST_PLACES;
      const named = places.slice(0, MOST_PLACES).join(', ');
      return [`  ${said}`, `    ${named}${more > 0 ? `, and ${more} more` : ''}`];
    });
}

/** `run_flow import`: the flows, and a word on all that is not the same in them. */
export function imported(
  policy: Policy,
  o: { file?: string | undefined; to?: string | undefined; overwrite?: boolean | undefined },
) {
  const { file, to, overwrite } = o;
  if (!file)
    throw new ToolError(
      'import needs file: a Maestro .yaml file, or a folder of them',
      'INVALID_ARGUMENT',
    );
  const r = importFlows(policy, { file, to, overwrite });
  const { flows, notes, counts, refused, skipped, workspace, base } = r;
  const placeOf = (path: string) => relative(base, path);
  const steps = flows.reduce((n, f) => n + f.steps, 0);
  const made = `${flows.length} flow${flows.length === 1 ? '' : 's'}, ${stepsOf(steps)}`;
  const done =
    to === undefined
      ? `${made}, shown and not written: to, a folder, writes them`
      : `${made}, written to ${resolve(to)}`;
  const whole = to === undefined && flows.reduce((n, f) => n + f.text.length, 0) <= MOST_SHOWN;
  const none = notes.filter((n) => n.kind === 'none');
  const differs = notes.filter((n) => n.kind === 'differs');
  const part = (title: string, lines: string[]) => (lines.length > 0 ? ['', title, ...lines] : []);
  const text = [
    done,
    ...flows.flatMap((f) => {
      const name = to === undefined ? placeOf(f.to) : relative(resolve(to), f.to);
      return whole ? ['', `${name}:`, f.text.trimEnd()] : [`  ${name}: ${stepsOf(f.steps)}`];
    }),
    '',
    `commands: ${counts.same} the same, ${counts.differs} nearly, ${counts.none} with no step`,
    ...part(
      'no step: an `unrecorded` line stands there, and a run fails at it until it is replaced or deleted',
      grouped(none, placeOf),
    ),
    ...part('nearly the same, with a comment that says how', grouped(differs, placeOf)),
    ...part(
      'in every flow',
      EVERYWHERE.map((l) => `  ${l}`),
    ),
    ...part(
      "the folder's config",
      workspace.map((l) => `  ${l}`),
    ),
    ...(refused.length + skipped.length > 0 ? [''] : []),
    ...refused.map((f) => `not read: ${placeOf(f.file)}: ${f.why}`),
    ...(skipped.length > 0
      ? [`no Maestro flow: ${skipped.map((f) => placeOf(f.file)).join(', ')}`]
      : []),
  ].join('\n');
  return reply(redact(policy, text), {
    done,
    flows: flows.map((f) => f.to),
    commands: counts,
    // a file left behind is no import of the folder
    exitCode: refused.length > 0 ? 1 : 0,
  });
}
