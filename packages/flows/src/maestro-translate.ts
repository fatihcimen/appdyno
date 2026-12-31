import { basename, dirname, resolve } from 'node:path';
import { nextStep } from '@appdyno/core';
import { FlowError, readStep, type Fresh, type FlowStep, type Only } from './format.js';
import { commandsOf } from './maestro.js';
import {
  asPlain,
  isRun,
  isStep,
  kept,
  offOf,
  oneLine,
  only,
  ownLine,
  stopsAgain,
  WithLines,
  type Body,
  type ImportCounts,
  type ImportNote,
  type Out,
} from './maestro-body.js';
import { commandOf, copiedChecks, stepsOf } from './maestro-commands.js';
import { Options, step, wrong, type Cx } from './maestro-options.js';
import { flowString, marked, NameBook, NO_JAVASCRIPT, NoForm, wordsOf } from './maestro-words.js';
import type { Scope, Value } from './maestro-words.js';
import { conditionOf } from './maestro-when.js';
import { MARK, plainOf, readMaestro, type MaestroFile, type Y } from './maestro-yaml.js';

/** Where a command stands, and what it is read with. */
type Place = {
  file: string;
  lines: string[];
  values: ReadonlyMap<string, Value>;
  app: string;
  /** The app the flow being written is for: another than `app` in a file read into it. */
  flowApp: string;
  only: Only | undefined;
  chain: string[];
  body: Body;
};

/** The most lines a `repeat` writes out, and the most that all the files read into others may. */
const MOST_REPEATED = 200;
const MOST_LINES = 50_000;

/** Whether Maestro can run it: `appId`, and not a web page's `url`. */
function appIdOf(f: MaestroFile): Y {
  const app = f.head.get('appId');
  if (app?.kind === 'word') return app;
  throw new FlowError('it is for a web page: a flow is for an app', f.head.get('url')?.line ?? 1);
}

/** Turns Maestro's files into flows' lines, each file once as itself, and again where a command runs it with values. */
export class Translator {
  readonly book = new NameBook();
  private readonly files = new Map<string, MaestroFile | FlowError | undefined>();
  private readonly bodies = new Map<string, Body>();
  private written = 0;

  /** `read`: a file's text, which throws where there is none. */
  constructor(private readonly read: (path: string) => string) {}

  /** A file read once: nothing where it is no Maestro flow, its fault where it cannot be read. */
  fileAt(path: string): MaestroFile | FlowError | undefined {
    if (!this.files.has(path)) {
      let file: MaestroFile | FlowError | undefined;
      try {
        file = readMaestro(this.read(path));
        if (file) appIdOf(file);
      } catch (e) {
        file = e instanceof FlowError ? e : new FlowError('there is no such file to read', 0);
      }
      this.files.set(path, file);
    }
    return this.files.get(path);
  }

  /** What became of every command, each file counted once, as itself. */
  counts(): ImportCounts {
    const sum = { same: 0, differs: 0, none: 0 };
    for (const { counts } of this.bodies.values())
      for (const k of ['same', 'differs', 'none'] as const) sum[k] += counts[k];
    return sum;
  }

  /** A file as its own flow. */
  bodyOf(path: string): Body {
    const known = this.bodies.get(path);
    if (known) return known;
    const body = this.translate(path, new Map(), undefined, undefined, [path]);
    this.bodies.set(path, body);
    return body;
  }

  private translate(
    path: string,
    given: ReadonlyMap<string, Value>,
    flowApp: string | undefined,
    by: Only | undefined,
    chain: string[],
  ): Body {
    const f = this.fileAt(path);
    if (!f) throw new NoForm(`${basename(path)} is no Maestro flow`);
    if (f instanceof FlowError) throw new NoForm(`${basename(path)} cannot be read: ${f.message}`);
    const body: Body = {
      outs: [],
      app: '',
      free: new Set(),
      declared: new Map(),
      notes: [],
      counts: { same: 0, differs: 0, none: 0 },
    };
    const at: Place = {
      ...{ file: path, lines: f.lines, values: given, app: '', flowApp: '', only: by },
      ...{ chain, body },
    };
    at.values = this.valuesOf(f.head.get('env'), at);
    const app = appIdOf(f);
    at.app = body.app = wordsOf(
      app.kind === 'word' ? app.text : '',
      this.scope(at, app.line, 'appId'),
    );
    at.flowApp = flowApp ?? at.app;
    this.ownHead(f, body);
    const hook = (name: string) => {
      const y = f.head.get(name);
      return y?.kind === 'list' ? y : undefined;
    };
    const start = hook('onFlowStart');
    if (start)
      body.outs.push({ comment: 'onFlowStart', ...only(by) }, ...this.list(start.items, at));
    const first = f.commands[0];
    const own = first && ownLine(first, at)?.match(/^fresh (stop|clear)$/)?.[1];
    const freshly = own === 'stop' ? 'stopApp' : own === 'clear' ? 'clearState' : undefined;
    const isFresh = first?.kind === 'word' && first.text === freshly;
    if (isFresh) {
      body.fresh = own as Fresh;
      body.counts.same++;
    }
    body.outs.push(...this.list(isFresh ? f.commands.slice(1) : f.commands, at));
    const end = hook('onFlowComplete');
    if (end && end.items.length > 0) body.after = this.after(end.items, at);
    return body;
  }

  /** What an export wrote of the head beside the commands: see `toMaestro`. */
  private ownHead(f: MaestroFile, body: Body) {
    const until = f.commands[0]?.line ?? f.lines.length;
    for (const line of f.lines.slice(0, until)) {
      const [, word, value] = /^# flow: (param|secret|fresh) (\w+)$/.exec(line) ?? [];
      if (word === 'fresh' && value === 'keep') body.fresh = 'keep';
      if ((word === 'param' || word === 'secret') && value) body.declared.set(value, word);
    }
  }

  /** The commands after a flow: the file they run alone, as a teardown names one, or their lines. */
  private after(items: Y[], at: Place): Body['after'] {
    const [one, more] = items;
    const { name, value } = !more && one ? commandOf(one) : { name: '', value: undefined };
    const file =
      value?.kind === 'word'
        ? value
        : value?.kind === 'map' && value.entries.size === 1
          ? value.entries.get('file')
          : undefined;
    const outs = this.list(items, at);
    if (name !== 'runFlow' || file?.kind !== 'word' || !outs.some((o) => isRun(o))) return { outs };
    return { file: resolve(dirname(at.file), file.text) };
  }

  /** The names an `env` gives, over those there are; a text that has no form is refused where it is used. */
  private valuesOf(env: Y | undefined, at: Place): ReadonlyMap<string, Value> {
    if (env?.kind !== 'map') return at.values;
    const values = new Map(at.values);
    for (const [name, y] of env.entries) {
      if (y.kind !== 'word') continue;
      const where = `${basename(at.file)}:${y.line}`;
      try {
        const text = wordsOf(y.text, this.scope({ ...at, values }, y.line, 'env'));
        values.set(name, this.book.constant(name, text, where));
        if (/\|\||\?\?/.test(y.text)) this.book.defaulted.add(name);
      } catch (e) {
        if (!(e instanceof NoForm)) throw e;
        values.set(name, e);
      }
    }
    return values;
  }

  private note(at: Place, line: number, command: string, kind: ImportNote['kind'], e: NoForm) {
    const file = at.file;
    const { message: why, instead } = e;
    at.body.notes.push({ file, line, command, kind, why, ...(instead && { instead }) });
  }

  /** A scope for the head's own texts, each difference said at once. */
  private scope(at: Place, line: number, command: string): Scope {
    return {
      book: this.book,
      values: at.values,
      say: (why) => this.note(at, line, command, 'differs', new NoForm(why)),
      free: (name) => at.body.free.add(name),
    };
  }

  list(items: Y[], at: Place): Out[] {
    const outs: Out[] = [];
    for (let i = 0; i < items.length;) {
      const own = this.exported(items, i, at);
      if (own) {
        outs.push({ step: own.step, ...only(at.only) });
        at.body.counts.same += own.count;
        i += own.count;
        continue;
      }
      const y = items[i];
      if (!y) break;
      i += this.command(y, items.slice(i + 1), at, outs);
    }
    this.written += outs.length;
    if (this.written > MOST_LINES)
      throw new FlowError(`its files run one another into more than ${MOST_LINES} lines`, 0);
    return outs;
  }

  /**
   * A step an export wrote in a comment above the commands it became, as they alone do not say all of it: taken where
   * its export is still what stands under it, so that commands changed since are read as they are.
   */
  private exported(
    items: Y[],
    i: number,
    at: Place,
  ): { step: FlowStep; count: number } | undefined {
    const [first] = items.slice(i);
    const line = first && ownLine(first, at);
    if (!line) return undefined;
    try {
      const said = readStep(line);
      const commands = commandsOf(said);
      const there = items.slice(i, i + commands.length).map(plainOf);
      return JSON.stringify(there) === JSON.stringify(commands.map(asPlain))
        ? { step: said, count: commands.length }
        : undefined;
    } catch {
      return undefined;
    }
  }

  /** One command's lines added to `outs`, and how many commands were read: the checks of a copied text go with it. */
  private command(y: Y, after: Y[], at: Place, outs: Out[]): number {
    const says: string[] = [];
    const labels: string[] = [];
    const cx: Cx = {
      ...this.scope(at, y.line, ''),
      say: (why) => {
        if (!says.includes(why)) says.push(why);
      },
      app: at.flowApp,
      own: at.app,
      label: (text) => void labels.push(text),
    };
    const { counts } = at.body;
    let name = '?';
    let made: Out[] = [];
    let hole: NoForm | undefined;
    let read = 1;
    try {
      const command = commandOf(y);
      name = command.name;
      const copied = name === 'copyTextFrom' ? copiedChecks(command.value, after, cx) : undefined;
      if (copied) read += copied.commands - 1;
      made =
        this.holder(name, command.value, cx, at) ??
        (copied?.steps ?? stepsOf(name, command.value, cx)).flatMap((st) => kept(st, at.only));
    } catch (e) {
      if (!(e instanceof NoForm)) throw e;
      hole = e;
    }
    const by = only(hole instanceof WithLines ? (hole.by ?? at.only) : at.only);
    const where = `${basename(at.file)}:${y.line} ${name}`;
    outs.push(...labels.map((text) => ({ comment: oneLine(text), ...by })));
    if (hole) {
      this.note(at, y.line, name, 'none', hole);
      counts.none += read;
      outs.push(
        {
          comment: `no step for ${where}${hole.instead ? `. Instead: ${hole.instead}` : ''}`,
          ...by,
        },
        { step: step('unrecorded', { what: `${where}: ${hole.message}` }), ...by },
        ...(hole instanceof WithLines ? hole.outs : []),
      );
      return read;
    }
    if (name === 'launchApp' && stopsAgain(outs, made)) made.shift();
    for (const why of says) this.note(at, y.line, name, 'differs', new NoForm(why));
    counts[says.length > 0 ? 'differs' : 'same'] += read;
    outs.push(...says.map((why) => ({ comment: `${where}: ${why}`, ...by })), ...made);
    return read;
  }

  /** The commands that hold others. */
  private holder(name: string, value: Y | undefined, cx: Cx, at: Place): Out[] | undefined {
    if (name === 'runFlow') return this.runFlow(new Options(value, cx, 'file'), at);
    if (name === 'retry') {
      const o = new Options(value, cx);
      o.number('maxRetries');
      cx.say(
        `its commands are tried once: a step here waits for its target, and ${nextStep('run_flow', { action: 'test', retries: 1 }, 'appdyno test --retries 1')} runs a file that failed again`,
      );
      return this.held(o, at);
    }
    if (name !== 'repeat') return undefined;
    const o = new Options(value, cx);
    const times = o.has('while') ? undefined : o.number('times');
    if (times === undefined) {
      o.at('while');
      o.at('times');
      throw this.off(
        new NoForm(
          'a flow takes no step for as long as the screen shows something',
          'the lines below as often as they are needed, or scroll_to an element',
        ),
        o,
        at,
      );
    }
    const outs = this.held(o, at);
    const steps = outs.filter(isStep).length;
    if (!Number.isInteger(times) || times < 0 || times * steps > MOST_REPEATED)
      throw new WithLines(
        new NoForm(
          `a flow has a line for each step, and ${times} times these is past ${MOST_REPEATED}`,
          'the lines below, as often as they are needed',
        ),
        offOf(outs),
      );
    return Array.from({ length: times }, (_, k) => (k === 0 ? outs : outs.filter(isStep))).flat();
  }

  /** What a command that holds others would run, as comments under its hole; what it holds counts as left out too. */
  private off(e: NoForm, o: Options, at: Place): WithLines {
    const body: Body = { ...at.body, notes: [], counts: { same: 0, differs: 0, none: 0 } };
    let outs: Out[] = [];
    try {
      outs = this.held(o, { ...at, body });
    } catch (inner) {
      if (!(inner instanceof NoForm)) throw inner;
    }
    at.body.counts.none += body.counts.same + body.counts.differs + body.counts.none;
    return new WithLines(e, offOf(outs), at.only);
  }

  private runFlow(o: Options, at: Place): Out[] {
    const when = o.at('when');
    let how: { by?: Only | 'never' | undefined; hole?: NoForm } = {};
    try {
      if (when) how = conditionOf(when, o.cx);
    } catch (e) {
      throw e instanceof NoForm ? this.off(e, o, at) : e;
    }
    const { by, hole } = how;
    if (by === 'never' || (by && at.only && by !== at.only))
      return [{ comment: 'left out: its condition never holds here', ...only(at.only) }];
    const inside = { ...at, only: at.only ?? by };
    if (hole) throw this.off(hole, o, inside);
    return this.held(o, inside);
  }

  /** The commands a command holds, in its place: its own, or those of the file it names. */
  private held(o: Options, at: Place): Out[] {
    const values = this.valuesOf(o.at('env'), at);
    const inner = { ...at, values };
    const commands = o.at('commands');
    const file = o.text('file');
    o.done();
    if (commands) {
      if (commands.kind !== 'list') throw wrong('its commands are a list');
      return this.list(commands.items, inner);
    }
    if (file === undefined) throw wrong('it has neither a file nor commands');
    if (!file.trim() || file.includes(MARK)) throw NO_JAVASCRIPT('file a value names');
    return this.other(resolve(dirname(at.file), file), inner);
  }

  /** Another file in this place: run as its own flow, or read in where values or another app come with the command. */
  private other(path: string, at: Place): Out[] {
    if (at.chain.includes(path)) throw new NoForm('a flow cannot run itself');
    const own = this.bodies.get(path) ?? this.translateOwn(path, at);
    const given = [...own.free].filter((n) => at.values.has(n));
    for (const n of own.free) if (!at.values.has(n)) at.body.free.add(n);
    const same = given.every((n) => at.values.get(n) === marked(this.book.of(n)));
    const by = only(at.only);
    if (same && own.app === at.flowApp && !(at.only && this.isForBut(own, at.only))) {
      if (!own.outs.some(isStep)) return [{ comment: `${basename(path)} runs nothing`, ...by }];
      return [
        ...this.freshOf(own, at),
        { step: step('run', { file: path }), ...by },
        ...this.ending(own, at),
      ];
    }
    const chain = [...at.chain, path];
    const body = this.translate(path, at.values, at.flowApp, at.only, chain);
    at.body.notes.push(...body.notes);
    return [
      { comment: `from ${basename(path)}`, ...by },
      ...this.freshOf(body, at),
      ...body.outs,
      ...this.ending(body, at),
    ];
  }

  /** What an exported file's `fresh` makes of its app, as a step where another file runs it. */
  private freshOf({ fresh, app }: Body, at: Place): Out[] {
    if (fresh !== 'stop' && fresh !== 'clear') return [];
    const other = app === at.flowApp ? undefined : flowString(app);
    return [{ step: step(fresh, { app: other }), ...only(at.only) }];
  }

  private translateOwn(path: string, at: Place): Body {
    const body = this.translate(path, new Map(), undefined, undefined, [...at.chain, path]);
    // read from inside the file it runs, it may have a hole there that it has not as itself
    if (at.chain.length === 1 || !body.notes.some((n) => n.why.includes('cannot run itself')))
      this.bodies.set(path, body);
    return body;
  }

  /** What a file another one runs does after its own commands. */
  private ending({ after }: Body, at: Place): Out[] {
    if (!after) return [];
    const by = only(at.only);
    const said: Out = {
      comment: 'onFlowComplete: here only where the steps above passed',
      ...by,
    };
    const run = 'file' in after && { step: step('run', { file: after.file }), ...by };
    return [said, ...(run ? [run] : 'outs' in after ? after.outs : [])];
  }

  /** Whether a file, or one it runs, has a step that is not for `by`: a flow run for one platform may hold none. */
  private isForBut(body: Body, by: Only): boolean {
    return body.outs.some(
      (o) =>
        (o.only && o.only !== by) ||
        (isRun(o) && this.isForBut(this.bodyOf(String(o.step.args.file)), by)),
    );
  }
}
