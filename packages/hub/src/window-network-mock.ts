import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  stateDir,
  writeWhole,
  type Device,
  type NetworkEntry,
  type ViewerControl,
  type ViewerTold,
} from '@appdyno/core';
import { exactJsonOf, jsonOf, pathKeys, valueAt } from '@appdyno/flows';
import {
  bodyOperation,
  captureDetail,
  captures,
  cleanHeaders,
  hiddenRules,
  isCut,
  queryOperation,
  ruleId,
  ruleLine,
  takenBy,
  wayOf,
  type Detail,
} from '@appdyno/ops';
import { formLine, ruleForm, type RuleForm } from './window-network-form.js';
import { ruleFields } from './window-network-rules.js';
import type { paneHar } from './window-network-har.js';
import { NO_REQUEST, type Whole } from './window-network-shows.js';
import type { networkTools } from './window-network-tools.js';

/** A rule's line holds this much, as the op takes one: a body past it goes in a file, which the rule reads. */
const MAX_LINE = 4_000;

/**
 * Headers of an answer that say how it was carried, or when: a rule's own answer is carried another way, its body
 * neither packed nor of that length.
 */
const CARRIED =
  /^(age|alt-svc|connection|content-encoding|content-length|date|keep-alive|trailer|transfer-encoding|vary|via)$/i;
const HIDDEN = '•••';

/** A body in a file of its own, by what it holds: one that is there already is that one, and no rule's file changes. */
function bodyFile(body: string) {
  const dir = join(stateDir(), 'exports');
  const name = createHash('sha256').update(body).digest('hex').slice(0, 12);
  const file = join(dir, `mock ${name}.${/^\s*[{[]/.test(body) ? 'json' : 'txt'}`);
  // whole or not at all: a part of it under its name would be taken for it from then on
  if (!existsSync(file)) writeWhole(file, body);
  return file;
}

/** The line a form's rule is set by, `was` the one it was opened on: a body too long for a line in a file. */
export function savedLine(form: RuleForm, was?: string): string {
  const line = formLine(form, was);
  if (line.length <= MAX_LINE || form.does !== 'answer' || form.body === undefined) return line;
  const { body, ...rest } = form;
  return formLine({ ...rest, file: bodyFile(body) }, was);
}

/** What a rule asks to take a request like this one: its method, its address, and the GraphQL operation it names. */
function asksOf({ entry, detail }: Whole): Omit<RuleForm, 'does'> {
  const url = new URL(entry.url ?? '');
  const operation = bodyOperation(detail?.requestBody) ?? queryOperation(entry.url);
  return {
    ...(entry.method && { method: entry.method }),
    host: url.host,
    path: url.pathname,
    ...(operation && { conditions: [{ is: 'operation' as const, value: operation }] }),
  };
}

/**
 * What a server answered as a rule's own answer, cleaned as an agent reads it: a header whose value is hidden is left
 * out, as the app would read the marks in its place, and a body kept in part or not at all, which `lacks` says.
 */
function answerOf({ entry, detail }: Whole, clean: (text: string) => string) {
  const headers = cleanHeaders(clean, detail?.responseHeaders ?? {})
    .filter(({ name, value }) => !CARRIED.test(name) && !value.includes(HIDDEN))
    // the name a rule's `type=` is known by, whatever case a server writes it in
    .map(({ name, value }) => ({
      name: /^content-type$/i.test(name) ? 'Content-Type' : name,
      value,
    }));
  const { responseBody: body, responseBodySize: size } = detail ?? {};
  const lacks =
    body === undefined
      ? !detail || size
        ? ('none' as const)
        : undefined
      : isCut(body, size)
        ? ('part' as const)
        : undefined;
  return {
    form: {
      does: 'answer' as const,
      status: entry.status ? String(entry.status) : '200',
      ...(headers.length > 0 && { headers }),
      ...(body !== undefined && body !== '' && !lacks && { body: clean(body) }),
    },
    lacks,
  };
}

/** What stands for a value that is hidden, in quotes of its own where the value had none. */
const readable = (body: string) => body.replace(/([:[,]\s*)•••/g, `$1"${HIDDEN}"`);

/**
 * The value at `path` of the JSON a server answered, written as `set=` reads one, for a person to change; empty where
 * it is hidden or not there.
 */
function valueWord({ detail }: Whole, path: string, clean: (text: string) => string) {
  const body = exactJsonOf(readable(clean(detail?.responseBody ?? '')));
  const value = body && valueAt(body.value, pathKeys(path) ?? []);
  const text = JSON.stringify(value) as string | undefined;
  // a text goes in with no quotes, but for one that would read as another value without them
  const word = typeof value === 'string' && !jsonOf(value) ? value : (text ?? '');
  return word.includes(HIDDEN) ? '' : word;
}

/**
 * The requests the window's list is of, and what was kept of each: those of the HAR a person opened, else of the
 * capture that runs, else of the one this window stopped and keeps.
 */
export function listedOf(
  device: Device,
  har: ReturnType<typeof paneHar>,
  tools: ReturnType<typeof networkTools>,
  answer: (m: Record<string, unknown>) => void,
) {
  return {
    whole: async (id: number): Promise<Whole | undefined> => {
      if (har.isOpen()) return har.whole(id);
      const one = await tools.whole(id);
      if (!one) answer({ ok: false, text: NO_REQUEST });
      return one;
    },
    seen: async (): Promise<{ entries: NetworkEntry[]; detail: Detail }> => {
      if (har.isOpen())
        return { entries: har.entries(), detail: async (id) => (await har.whole(id))?.detail };
      const c = captures.read(device.serial);
      const way = wayOf({ device }, c);
      if (!c?.handle || !way)
        return {
          entries: tools.keptEntries() ?? [],
          detail: async (id) => (await tools.whole(id))?.detail,
        };
      const { entries } = await way.read(c.handle, true);
      return {
        entries: entries.map((e, i) => ({ ...e, id: e.id ?? i })),
        detail: captureDetail({ device }, c),
      };
    },
  };
}

/** What the form of a rule asks of the hub as a person fills it, and the form a request is made one of. */
export function mockControls(
  /** The rules the window has: the running capture's, or those kept for the next. */
  linesNow: () => string[],
  clean: (text: string) => string,
  tell: (m: ViewerTold<'network'>) => void,
  listed: ReturnType<typeof listedOf>,
) {
  /** The form asked of last: an answer to one before it says nothing. */
  let latest = 0;

  /** The rule above that would take all this one would, where it is to stand. */
  const hiddenBy = (line: string, id: string | undefined) => {
    const lines = linesNow();
    const at = id === undefined ? -1 : lines.findIndex((l) => ruleId(l) === id);
    return hiddenRules(at < 0 ? [...lines, line] : lines.with(at, line)).get(ruleId(line));
  };

  return {
    networkRuleTry: async ({ turn, form, rule, id }: ViewerControl<'networkRuleTry'>) => {
      const mine = (latest += 1);
      const was = id === undefined ? undefined : linesNow().find((l) => ruleId(l) === id);
      let line: string;
      /** A text as the form that would hold it, so that a person can go on in its fields. */
      let read: RuleForm | undefined;
      try {
        line = rule === undefined ? formLine(form as RuleForm, was) : ruleLine(rule);
        if (rule !== undefined) read = ruleForm(line);
      } catch (e) {
        tell({ trying: { turn, wrong: (e as Error).message } });
        return;
      }
      const { entries, detail } = await listed.seen();
      const going = () => mine === latest;
      const found = going() ? await takenBy(line, entries, detail, going) : undefined;
      if (!found || !going()) return;
      const by = hiddenBy(line, id);
      tell({
        trying: {
          turn,
          ids: found.ids,
          ...(found.unsure > 0 && { unsure: found.unsure }),
          ...(by && { hiddenBy: by }),
          rule: ruleLine(line),
          ...(read && { form: read }),
        },
      });
    },

    /**
     * A rule of a request's answer, or of another's by `like`, for the person to change or set; or, by a path, of one
     * value of its real answer, as it stands.
     */
    networkMockFrom: async ({ id, path, like, turn }: ViewerControl<'networkMockFrom'>) => {
      const one = await listed.whole(id);
      if (!one) return;
      if (path !== undefined) {
        const changes = [{ is: 'value' as const, name: path, value: valueWord(one, path, clean) }];
        tell({ form: { ...asksOf(one), does: 'change', changes } });
        return;
      }
      const answered = like === undefined ? one : await listed.whole(like);
      if (!answered) return;
      const { form: answer, lacks } = answerOf(answered, clean);
      const form: RuleForm = { ...asksOf(one), ...answer };
      const rule = savedLine(form);
      // its line and its older fields, for a window that knows no form
      const of = { id, ...(like !== undefined && { like }), ...(turn && { turn }) };
      tell({ form, rule, of, fields: ruleFields(rule), ...(lacks && { lacks }) });
    },
  };
}
