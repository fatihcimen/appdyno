import { asArgs, cancelled, inOp, noting } from '@appdyno/core';
import { DeviceError, ERROR_TRAITS, type ErrorCode } from '@appdyno/protocol';
import { z } from 'zod';
import type { Step } from './step-schemas.js';
import { lacking, takenBy, type Asked } from './takes.js';

/** A refusal the agent can act on (shown as the tool's error text, never a stack). */
/** Whether a failed action's touch went out: `unknown` is a device that stopped answering, and the screen will say. */
export type Dispatched = boolean | 'unknown';

export class ToolError extends Error {
  constructor(
    message: string,
    readonly code: ErrorCode,
    readonly hint?: string,
    public dispatched?: Dispatched,
  ) {
    super(message);
  }
}

/** What a refused action says of its touch, as its `dispatched` does. */
export const WORDS = {
  yes: 'the touch was sent',
  no: 'no touch was sent',
  unknown: 'the touch may have been sent: read the screen before trying again',
};

/** A failure of an action as a refusal that says whether its touch went out. */
export function refusedAction(err: unknown): never {
  try {
    refused(err);
  } catch (e) {
    if (e instanceof ToolError && e.dispatched === undefined)
      e.dispatched =
        // a device that stopped answering may have made the touch before it did; any other refusal comes before it
        ERROR_TRAITS[e.code].touch === 'may have gone' || (err instanceof DeviceError && err.sent)
          ? 'unknown'
          : false;
    // a call that was wrong is said to be: it touched nothing, as `dispatched` has it
    if (
      e instanceof ToolError &&
      e.code !== 'INVALID_ARGUMENT' &&
      !/touch (was|may)/.test(e.message)
    )
      e.message += ` (${WORDS[e.dispatched === 'unknown' ? 'unknown' : e.dispatched ? 'yes' : 'no']})`;
    throw e;
  }
}

const NO_FOCUS = 'no editable field has the focus';
const NO_FOCUS_HINT = 'tap the field first (or give type_text a ref)';
export const CONNECTION_HINT = 'the device is not connected or its agent stopped; try once more';
export const NO_ANSWER_HINT = 'the device did not answer; read the screen and try again';
export const STALE_HINT = 'read the screen again, and act on what it shows now';
/** What to do, where the driver has nothing better to say (a build's log tail, which process holds the port). */
const HINTS: Partial<Record<ErrorCode, string>> = {
  TIMEOUT: NO_ANSWER_HINT,
  DEVICE_GONE: CONNECTION_HINT,
  AGENT_UNAVAILABLE: CONNECTION_HINT,
  STALE: STALE_HINT,
};

/** A device failure as the agent's error: what failed and what to do, each said once, by `refusalText`. */
export function refused(err: unknown): never {
  if (!(err instanceof DeviceError)) throw err;
  if (err.code === 'NO_FOCUS') throw new ToolError(NO_FOCUS, err.code, NO_FOCUS_HINT);
  // one that never began says so, whatever its code says of a call that did
  const dispatched = err.unsent ? false : undefined;
  throw new ToolError(err.message, err.code, err.hint ?? HINTS[err.code], dispatched);
}

/** The refusal of a call given up before anything of it left for the device: it says no touch was sent. */
export function givenUp(what: string) {
  const { message, code, hint } = cancelled(what);
  return new ToolError(message, code, hint, false);
}

/** A refusal in words, whole for a client that reads only them: its code first, its hint last. */
export const refusalText = ({ code, message, hint }: ToolError) =>
  `${code}: ${message}${hint && !message.endsWith(hint) ? `\nhint: ${hint}` : ''}`;

export type Block =
  { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

/** What differs from MCP's defaults, which are: not read-only, destructive, not idempotent, open world. */
export type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint: boolean;
};

/** What a tool answers: the text (and images), and a summary matching its output schema. */
export type ToolResult<D = Record<string, unknown>> = { blocks: Block[]; data: D };

export type Tool = {
  title: string;
  description: string;
  input: z.ZodObject;
  /** A tool of several parts answers as the part that ran: one of their schemas. */
  output: z.ZodType;
  annotations: ToolAnnotations;
  /** Whether a call of an op that may act only reads, by its arguments: it runs beside the client's actions, as a read. */
  readsOnly?: (args: Record<string, unknown>) => boolean;
  /** Of a tool of several parts, the arguments the part of this call takes, as the tool names them. */
  takes?: (args: Record<string, unknown>) => string[];
  /** The one touch or check a call is, where it is one: run_steps runs it among its own, with no screen read between. */
  step?: (args: Record<string, unknown>) => Step | undefined;
  handler: (args: Record<string, unknown>) => Promise<ToolResult>;
};

/** One operation: a tool on the MCP surface and a command on the CLI. */
export type Op = Tool & { name: string };

/**
 * What a tool of several parts is made of: the schemas and the work of one of them, under the name the tool picks it
 * by. No surface lists it, so it has no words for a caller; its annotations say what its own calls do.
 */
export type Part = Omit<Op, 'title' | 'description' | 'output'> & { output: z.ZodObject };

type PartDef<N, S extends z.ZodObject, O extends z.ZodObject> = {
  name: N;
  input: S;
  output: O;
  annotations: ToolAnnotations;
  readsOnly?: (args: z.infer<S>) => boolean;
  step?: (args: Record<string, unknown>) => Step | undefined;
  run: (args: z.infer<S>) => Promise<ToolResult<z.infer<O>>>;
};

/**
 * A part, whose device failures reach the surfaces as refusals wherever in its `run` they came from, and whose answer
 * says what its call did on the way, as a fetch that made it take longer.
 */
export function definePart<const N extends string, S extends z.ZodObject, O extends z.ZodObject>(
  def: PartDef<N, S, O>,
): Omit<Part, 'name' | 'input' | 'output'> & { name: N; input: S; output: O } {
  const { run, readsOnly, ...rest } = def;
  return {
    ...rest,
    ...(readsOnly && { readsOnly: (args) => readsOnly(args as z.infer<S>) }),
    handler: async (args) => {
      const notes: string[] = [];
      try {
        const { value } = await noting(() => inOp(() => run(args as z.infer<S>)), notes);
        return notes.length
          ? { ...value, blocks: [...value.blocks, ...text(notes.join('\n'))] }
          : value;
      } catch (e) {
        // what it found on the way is said with its refusal too: another device behind the serial, as its agent failed
        if (notes.length > 0 && e instanceof Error) e.message += `\n${notes.join('\n')}`;
        return refused(e);
      }
    },
  };
}

/**
 * What each input is in full: what it goes with, its limits, and what is taken where none is given. The command line's
 * help prints it, and a refused argument is told it; `listed.ts` has the fewer words a model reads in the list.
 */
export type Words<S extends z.ZodObject> = { [K in keyof S['shape']]?: string };

/** The same input, each argument that has words here with them in its schema. */
export const worded = <S extends z.ZodObject>(input: S, words: Words<S> = {}): S =>
  input.extend(
    Object.fromEntries(
      Object.entries(words).map(([k, said]) => [
        k,
        (input.shape[k] as z.ZodType).describe(String(said)),
      ]),
    ),
  ) as unknown as S;

/** An op that is one part: a tool by itself, with the words a caller reads. */
export const defineOp = <const N extends string, S extends z.ZodObject, O extends z.ZodObject>({
  title,
  description,
  words,
  ...part
}: PartDef<N, S, O> & { title: string; description: string; words?: Words<NoInfer<S>> }) => ({
  title,
  description,
  ...definePart({ ...part, input: worded(part.input, words) }),
});

const SERVER_CHECKS = new Set([
  'maxLength',
  'minLength',
  'maxItems',
  'minItems',
  'pattern',
  'minimum',
  'maximum',
]);

const withoutChecks = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(withoutChecks);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(
    Object.entries(v)
      // an object under such a name is an argument called that
      .filter(([k, x]) => !SERVER_CHECKS.has(k) || typeof x === 'object')
      // a record's keys are strings in JSON whatever a schema says of them
      .filter(([k, x]) => k !== 'propertyNames' || JSON.stringify(x) !== '{"type":"string"}')
      .map(([k, x]) => [k, withoutChecks(x)]),
  );
};

/**
 * An op's arguments as a client's catalog holds them: what has a default is optional. A limit or a pattern is
 * the server's to refuse and no client's to know: left out, as a catalog is read on every session.
 */
export function inputSchemaOf(op: Pick<Tool, 'input'>) {
  const { $schema: _, ...schema } = z.toJSONSchema(op.input, { io: 'input', target: 'draft-7' });
  return withoutChecks(schema) as { type: 'object'; [k: string]: unknown };
}

/** What a transport holds a call to: nothing, as `argumentsFor` does it, with a code and a hint. */
export const ANY_ARGUMENTS = z.looseObject({});

/** What to do about arguments refused, where no limit is to be told. */
export const CHANGE_HINT = 'change that and call again: nothing was done';

/**
 * Refuses the arguments of `given` that were given, where what was asked takes none of them: `what` says what was asked
 * and `takes` what they go with. An argument a tool lists is never dropped unsaid.
 */
export function refuseGiven(given: Record<string, unknown>, what: string, takes: string) {
  const extra = Object.keys(given).filter((k) => given[k] !== undefined);
  if (extra.length > 0)
    throw new ToolError(
      `${extra.join(', ')} ${extra.length > 1 ? 'do' : 'does'} not go with ${what}`,
      'INVALID_ARGUMENT',
      `${takes}: leave ${extra.length > 1 ? 'them' : 'it'} out, or ask for that: nothing was done`,
      false,
    );
}

/**
 * What to do about arguments refused: a number past its limit is told the limit, as a client's catalog has none, and an
 * input of `input` given in the wrong form is told in its full words, as the list may say less of it. A word that is
 * none of a list's has the list in the refusal, and an argument by a name there is none of has the names there are.
 */
export function argumentsHint(
  issues: z.core.$ZodIssue[],
  asked: Asked,
  args: unknown = {},
  flag = '',
) {
  const { input } = asked;
  const limits = issues.flatMap((x) =>
    x.code === 'too_big' && x.origin === 'number'
      ? [`${flag}${x.path.join('.')} is at most ${String(x.maximum)}`]
      : [],
  );
  const wrong = issues.flatMap((x) =>
    x.code === 'invalid_type' && !lacking(x, input, '') ? [String(x.path[0])] : [],
  );
  const strange = issues.flatMap((x) =>
    x.code === 'unrecognized_keys' && x.path.length === 0 ? x.keys : [],
  );
  const within = issues.flatMap((x) => {
    const named = x.code === 'unrecognized_keys' && objectOf(input.shape[String(x.path[0])]);
    return named && x.path.length === 1
      ? [`${flag}${String(x.path[0])} takes ${Object.keys(named.shape).join(', ')}`]
      : [];
  });
  const takes = [
    ...(strange.length > 0 ? [takenBy(asked, isRecord(args) ? args : {}, strange, flag)] : []),
    ...within,
  ];
  const words = [...new Set(wrong)].flatMap((name) => {
    const said = (input.shape[name] as z.ZodType | undefined)?.description;
    return said ? [`${flag}${name}: ${said}; `] : [];
  });
  return `${words.join('')}${[...limits, ...takes, CHANGE_HINT].join(': ')}`;
}

/** A field's object, through an optional. */
const objectOf = (field: unknown) => {
  const f = field instanceof z.ZodOptional ? field.unwrap() : field;
  return f instanceof z.ZodObject ? f : undefined;
};

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

/**
 * Where words put beside a target go, by the schema's own selector: `text` beside a tap's target, or in a drag's `to`, is
 * its selector's, and a drag's `from` is the target at its top, as `to` is its end. The call as it would be taken, or
 * undefined where no selector takes any of them; by its flags where the caller writes a name with one.
 */
export function inSelector(
  schema: z.ZodObject,
  args: unknown,
  issues: z.core.$ZodIssue[],
  flag = '',
) {
  if (!isRecord(args)) return undefined;
  const call = structuredClone(args);
  let moved = false;
  for (const x of issues) {
    if (x.code !== 'unrecognized_keys') continue;
    let at: z.ZodObject | undefined = schema;
    let here: unknown = call;
    for (const p of x.path) {
      at = objectOf(at?.shape[String(p)]);
      here = isRecord(here) && Object.hasOwn(here, p) ? here[String(p)] : undefined;
    }
    const selector = objectOf(at?.shape.selector);
    if (!at || !selector || !isRecord(here)) continue;
    for (const k of x.keys) {
      // a name every object has from its prototype moves nowhere: written, it would change what objects are
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const value = here[k];
      const words =
        k === 'from' && 'to' in at.shape && isRecord(value)
          ? value
          : k in selector.shape
            ? { [k]: value }
            : undefined;
      if (!words) continue;
      Reflect.deleteProperty(here, k);
      moved = true;
      for (const [w, v] of Object.entries(words)) {
        if (w === '__proto__' || w === 'constructor' || w === 'prototype') continue;
        if (w in selector.shape)
          here.selector = { ...(isRecord(here.selector) && here.selector), [w]: v };
        else here[w] = v;
      }
    }
  }
  if (!moved) return undefined;
  return flag
    ? `a target goes in a selector: ${asArgs(call)}`
    : `a target goes in selector: ${JSON.stringify(call)}`;
}

/**
 * A call's arguments as its op takes them, or a refusal naming each one wrong; `flag`: how the caller writes a name;
 * `names`: what the caller calls an argument, where a tool hands its part one under another name; `asked`: the tool the
 * caller called and what it gave, where `op` is a part of one.
 */
export function argumentsFor(
  op: Pick<Tool, 'input' | 'takes'>,
  args: unknown,
  flag = '',
  names: Record<string, string> = {},
  asked: { tool: Asked; args: unknown } = { tool: op, args },
) {
  const checked = op.input.safeParse(args);
  if (checked.success) return checked.data;
  const issues = checked.error.issues.map((x) => ({
    ...x,
    path: x.path.map((p, i) => (i === 0 ? (names[String(p)] ?? p) : p)),
  }));
  throw new ToolError(
    issues
      .map((x) => {
        const name = `${flag}${x.path.join('.')}`;
        const lacks = x.path.length > 0 && lacking(x, asked.tool.input, name);
        return lacks || `${x.path.length ? `${name}: ` : ''}${x.message}`;
      })
      .join('; '),
    'INVALID_ARGUMENT',
    inSelector(op.input, args, issues, flag) ?? argumentsHint(issues, asked.tool, asked.args, flag),
    false,
  );
}

/** An op's output schema, taking no more than it names; of a tool of several parts, each part's so. */
export function strictOutput({ output }: Pick<Tool, 'output'>): z.ZodType {
  if (output instanceof z.ZodUnion)
    return z.union((output.options as z.ZodType[]).map((o) => strictOutput({ output: o })));
  return output instanceof z.ZodObject ? output.strict() : output;
}

export const text = (t: string): Block[] => [{ type: 'text', text: t }];

/** The words of an answer: its text blocks, in order. */
export const textOf = (blocks: Block[]) =>
  blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');

/** Each line once, where it first came, with how many times past one: a reader pays for every repeat. */
export const counted = (lines: string[]) =>
  [...new Set(lines)].map((l) => {
    const n = lines.filter((o) => o === l).length;
    return n > 1 ? `${l} ×${n}` : l;
  });

export const reply = <D>(t: string, data: D, extra: Block[] = []): ToolResult<D> => ({
  blocks: [{ type: 'text', text: t }, ...extra],
  data,
});

/** Reads the device, changes nothing. */
export const READ: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };
/**
 * Reads the device and writes a file on this Mac where its caller says: no client takes it as read-only and runs it
 * unasked, while here it runs as a read does, as the device stays as it was.
 */
export const SAVES: ToolAnnotations = { destructiveHint: false, openWorldHint: false };
/** Whether an op leaves the device as it was, whatever it writes on this Mac. */
export const onlyReads = (op: Pick<Tool, 'annotations'>) =>
  op.annotations.readOnlyHint === true || op.annotations === SAVES;
/** Acts on the device's screen (a tap may do anything the app does, but the call itself never leaves the device). */
export const ACT: ToolAnnotations = { destructiveHint: false, openWorldHint: false };
/** Changes device state beyond the screen (app data, apps, settings). */
export const DESTRUCTIVE: ToolAnnotations = { openWorldHint: false };
/**
 * The same of a tool that reaches beyond the device and this Mac: Apple's or Google's push service, a page on the web,
 * the hosts an app talks to, what a project's build fetches; and of a tool that may run one of those. What appdyno
 * fetches for itself, once and checked by its hash, a trace reader or a simulator's runner, makes no tool one. Never of `SAVES`,
 * which `onlyReads` knows by being that one object.
 */
export const beyond = (within: ToolAnnotations): ToolAnnotations => ({
  ...within,
  openWorldHint: true,
});
