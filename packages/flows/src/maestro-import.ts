import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { must } from '@appdyno/core';
import { FlowError, givesOf, namesOf, parseFlow, type FlowStep } from './format.js';
import { headLines, stepLine } from './flow-text.js';
import {
  isRun,
  isStep,
  oneLine,
  type Body,
  type ImportCounts,
  type ImportNote,
  type Out,
} from './maestro-body.js';
import { step } from './maestro-options.js';
import { Translator } from './maestro-translate.js';
import { flowString, isSecretName, NoForm } from './maestro-words.js';
import { CONFIGS, workspaceOf } from './maestro-workspace.js';
import { saysMaestro, type MaestroFile, type Y } from './maestro-yaml.js';
import { WORD } from './tokens.js';

export type { ImportCounts, ImportNote } from './maestro-body.js';

/** A flow made of a Maestro file: `to` is beside it, by its name. `after`: what runs after the file's own, its teardown. */
export type ImportedFlow = { from: string; to: string; text: string; steps: number; after?: true };

export type MaestroImport = {
  flows: ImportedFlow[];
  /** What is not the same, by file and line. */
  notes: ImportNote[];
  /** Every command of the files read, by what became of it. */
  counts: ImportCounts;
  /** Maestro's files that could not be read, and why. */
  refused: { file: string; line: number; why: string }[];
  /** What is no flow of Maestro's, or has nothing to run. */
  skipped: { file: string; why: string }[];
  /** What the folder's `config.yaml` says, and what does it here. */
  workspace: string[];
};

/** What holds for every flow an import writes, whatever its commands are: said once, and in no file. */
export const EVERYWHERE = [
  'text= takes the element whose label is the words, and where none is, one whose label holds them: Maestro takes the whole label alone',
  'a target that several elements fit is refused where Maestro takes the first: name it further, or add index=',
  'a step waits 10 s for its element unless timeoutMs= says otherwise, where Maestro waits 17 s',
  'a launch grants no permission, where Maestro grants them all: alert allow answers each prompt',
] as const;

const HEAD = new Set(['appId', 'url', 'name', 'tags', 'env', 'onFlowStart', 'onFlowComplete']);

/** The files a flow names in its `runFlow`s and its hooks, however deep: a name a value gives is none. */
function* filesIn(y: Y): Generator<string> {
  if (y.kind === 'list') for (const x of y.items) yield* filesIn(x);
  if (y.kind !== 'map') return;
  for (const [key, value] of y.entries) {
    if (key === 'runFlow' || key === 'retry') {
      const file = value.kind === 'map' ? value.entries.get('file') : value;
      if (file?.kind === 'word' && !file.text.includes('${')) yield file.text;
    }
    yield* filesIn(value);
  }
}

const posix = (path: string) => path.split(sep).join('/');

/** One import: its files' names, and each file as text. */
class Import {
  private readonly names = new Map<string, string>();
  private readonly notes: ImportNote[] = [];
  readonly flows: ImportedFlow[] = [];

  constructor(
    private readonly translator: Translator,
    /** Whether a file is one that others run, and Maestro does not run by itself. */
    private readonly isPart: (path: string) => boolean,
  ) {}

  /** Where a file's flow goes: beside it, with a `_` before a name that `appdyno test` is not to run by itself. */
  private to(path: string, like = basename(path, extname(path)), part = this.isPart(path)) {
    const key = `${path} ${like}`;
    const known = this.names.get(key);
    if (known) return known;
    // in any case: a Mac's disk has one file of `Pay.flow` and `pay.flow`
    const taken = new Set([...this.names.values()].map((n) => n.toLowerCase()));
    const base = join(dirname(path), `${part && !like.startsWith('_') ? '_' : ''}${like}`);
    let name = `${base}.flow`;
    // a.yaml beside a.yml
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}-${i}.flow`;
    this.names.set(key, name);
    return name;
  }

  private note(file: string, line: number, command: string, why: string) {
    this.notes.push({ file, line, command, kind: 'differs', why });
  }

  /** The tags as a flow has them, one word each. */
  private tagsOf(path: string, y: Y | undefined) {
    if (y?.kind !== 'list') return [];
    const tags = y.items.flatMap((x) => (x.kind === 'word' && x.text.trim() ? [x] : []));
    const as = (text: string) =>
      WORD.test(text) ? text : text.trim().replace(/[^\w.:/@+-]+/g, '-');
    for (const { text, line } of tags)
      if (as(text) !== text)
        this.note(
          path,
          line,
          'tags',
          `the tag ${JSON.stringify(text)} is ${as(text)} here: a tag is one word`,
        );
    return [...new Set(tags.map((t) => as(t.text)))];
  }

  /** The names a flow uses, each declared, and where a secret's value stands that it may not hold. */
  private declared(path: string, body: Body, steps: FlowStep[], app: string) {
    const used = [
      ...new Set([
        ...body.declared.keys(),
        ...namesOf(step('launch', { app })),
        ...steps.flatMap((st) => [...namesOf(st), ...givesOf(st)]),
      ]),
    ];
    const secret = (n: string) =>
      (body.declared.get(n) ?? (isSecretName(n) ? 'secret' : 'param')) === 'secret';
    const says = used.flatMap((name) => {
      const at = this.translator.book.heldAt.get(name);
      if (!at) return [];
      const why = `${name} is a secret here, given by an env file or the environment: its value stands in ${at}, and no flow holds one`;
      this.note(path, Number(at.split(':').at(-1)), 'env', why);
      return [why];
    });
    return { params: used.filter((n) => !secret(n)), secrets: used.filter(secret), says };
  }

  private lineOf = (to: string, o: Out): string => {
    if ('comment' in o) return `# ${o.comment}`;
    const st = 'off' in o ? o.off : o.step;
    const { file } = st.args;
    // the path from the flow it is written in
    const placed =
      st.action === 'run'
        ? step('run', { file: posix(relative(dirname(to), this.to(String(file)))) })
        : st;
    return `${'off' in o ? '#   ' : ''}${stepLine(placed)}`;
  };

  /** Lines with their platform: before one step, or around several. */
  private linesOf(to: string, outs: Out[]): string[] {
    const lines: string[] = [];
    for (let i = 0; i < outs.length;) {
      const by = must(outs[i], 'a line').only;
      let end = i;
      while (end < outs.length && outs[end]?.only === by) end++;
      const run = outs.slice(i, end);
      const own = run.map((o) => this.lineOf(to, o));
      const several = run.filter(isStep).length > 1;
      if (!by) lines.push(...own);
      else if (several) lines.push(`only ${by}`, ...own.map((l) => `  ${l}`), 'end');
      else
        lines.push(
          ...own.map((l, k) => (isStep(must(run[k], 'its line')) ? `only ${by} ${l}` : l)),
        );
      i = end;
    }
    return lines;
  }

  private write(path: string, to: string, body: Body, outs: Out[], head: string[], more: object) {
    const app = flowString(body.app);
    const steps = outs.filter(isStep);
    const { says, ...names } = this.declared(
      path,
      body,
      steps.map((o) => o.step),
      app,
    );
    const text = [
      `# from ${basename(path)}`,
      ...[...head, ...says].map((l) => `# ${oneLine(l)}`),
      ...headLines({ app, tags: [], ...names, ...more }),
      '',
      ...this.linesOf(to, outs),
      '',
    ].join('\n');
    // nothing is handed over that a run could not read
    parseFlow(text);
    this.flows.push({
      ...{ from: path, to, text, steps: steps.length },
      ...(to !== this.to(path) && { after: true }),
    });
  }

  /** A file as its flow, with one more for what runs after it, and the files it runs. */
  flowOf(path: string, f: MaestroFile): string[] {
    const body = this.translator.bodyOf(path);
    this.notes.push(...body.notes);
    const to = this.to(path);
    const name = f.head.get('name');
    const left = [...f.head].filter(([k]) => !HEAD.has(k));
    for (const [k, y] of left) this.note(path, y.line, k, 'left out: a flow has no such line');
    if (f.unread)
      this.note(path, f.unread, '---', 'left out: a third part, which Maestro never reads either');
    const { after, fresh } = body;
    let teardown: string | undefined;
    const runs = [...body.outs, ...(after && 'outs' in after ? after.outs : [])]
      .filter(isRun)
      .map((o) => String(o.step.args.file));
    if (after && 'file' in after) {
      teardown = this.to(after.file);
      runs.push(after.file);
    } else if (after?.outs.some(isStep)) {
      teardown = this.to(path, `_${basename(path, extname(path))}.teardown`, true);
      this.write(
        path,
        teardown,
        { ...body, declared: new Map() },
        after.outs,
        ['onFlowComplete'],
        {},
      );
    }
    this.write(path, to, body, body.outs, name?.kind === 'word' ? [name.text] : [], {
      tags: this.tagsOf(path, f.head.get('tags')),
      ...(fresh && { fresh }),
      ...(teardown && { teardownFile: posix(relative(dirname(to), teardown)) }),
    });
    return runs;
  }

  /** What was said of the flows written, once each: a file read into three others says it once. */
  said(): ImportNote[] {
    const seen = new Set<string>();
    return this.notes
      .filter((n) => {
        const key = JSON.stringify(n);
        return !seen.has(key) && !!seen.add(key);
      })
      .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  }
}

/** A file's text, or nothing where there is none. */
const textAt = (read: (path: string) => string, path: string) => {
  try {
    return read(path);
  } catch {
    return undefined;
  }
};

/**
 * Maestro's flows as `.flow` files, with a word on every command that means another thing here or has no step: that one is
 * a step that fails, so that no flow passes with a hole in it. `files` are Maestro's in `folder`, whose `config.yaml` says
 * which are tests; what they run is read too. Nothing is written: `read` gives a file's text, and throws where it has none.
 */
export function importMaestro(o: {
  folder: string;
  files: string[];
  read: (path: string) => string;
}): MaestroImport {
  const translator = new Translator(o.read);
  const config = CONFIGS.map((c) => join(o.folder, c)).find((c) => textAt(o.read, c) !== undefined);
  const workspace = workspaceOf(o.folder, config && textAt(o.read, config));
  const refused: MaestroImport['refused'] = [];
  const skipped: MaestroImport['skipped'] = [];
  const runBy = new Set<string>();
  const todo = [...new Set(o.files.map((f) => resolve(f)))].filter((f) => f !== config);
  const seen = new Set<string>();
  // every file they run too, however deep, before the first is named: a name says whether it is a test
  const reach = [...todo];
  for (let path = reach.pop(); path !== undefined; path = reach.pop()) {
    if (seen.has(path)) continue;
    seen.add(path);
    const f = translator.fileAt(path);
    if (!f || f instanceof FlowError) continue;
    for (const y of [...f.head.values(), ...f.commands])
      for (const file of filesIn(y)) {
        const target = resolve(dirname(path), file);
        runBy.add(target);
        reach.push(target);
      }
  }
  const made = new Import(translator, (path) => runBy.has(path) && !workspace.runs(path));
  const take = (path: string) => {
    const f = translator.fileAt(path);
    if (
      !f ||
      (f instanceof FlowError && o.files.length > 1 && !saysMaestro(textAt(o.read, path) ?? ''))
    )
      return void skipped.push({ file: path, why: 'not a Maestro flow' });
    try {
      if (f instanceof FlowError) throw f;
      if (!translator.bodyOf(path).outs.some(isStep))
        return void skipped.push({ file: path, why: 'nothing to run in it' });
      todo.push(...made.flowOf(path, f));
    } catch (e) {
      if (!(e instanceof NoForm || e instanceof FlowError)) throw e;
      refused.push({ file: path, line: e instanceof FlowError ? e.line : 0, why: e.message });
    }
  };
  const done = new Set<string>();
  for (let path = todo.shift(); path !== undefined; path = todo.shift()) {
    if (!done.has(path)) take(path);
    done.add(path);
  }
  return {
    flows: made.flows.sort((a, b) => a.to.localeCompare(b.to)),
    notes: made.said(),
    counts: translator.counts(),
    refused,
    skipped,
    workspace: workspace.said,
  };
}
