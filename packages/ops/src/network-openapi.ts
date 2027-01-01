import { STATUS_CODES } from 'node:http';
import type { NetworkDetail, NetworkEntry } from '@appdyno/core';
import { exactJsonOf, isExact } from '@appdyno/flows';
import { isObject, ONE, type Clean } from './network-body.js';
import { sentBody } from './network-kept.js';
import { shownEntry } from './network-line.js';

/** What a value is, as OpenAPI 3.0 says it: no value, no example and no length. */
type Schema = {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  nullable?: true;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: Schema;
  items?: Schema;
  oneOf?: Schema[];
};
type Content = Record<string, { schema: Schema }>;
type Parameter = { name: string; in: 'path' | 'query'; required: boolean; schema: Schema };
type Operation = {
  operationId: string;
  parameters?: Parameter[];
  requestBody?: { content: Content };
  responses: Record<string, { description: string; content?: Content }>;
  security?: Record<string, never[]>[];
};
type PathItem = { servers?: { url: string }[] } & Partial<Record<Method, Operation>>;
type OpenApi = {
  openapi: '3.0.3';
  info: { title: string; version: string; description: string };
  servers: { url: string }[];
  paths: Record<string, PathItem>;
  components?: { securitySchemes: Record<string, { type: 'http'; scheme: string }> };
};

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;
type Method = (typeof METHODS)[number];

/** One request whole, as a window and a HAR hold it. */
export type Asked = { entry: NetworkEntry; detail: NetworkDetail | undefined };
/** The same, read into where it went: a path by its pattern, and what its ids and its query hold. */
type Read = {
  method: Method;
  origin: string;
  path: string;
  ids: string[];
  query: [string, string][];
  detail: NetworkDetail | undefined;
  /** What its server answered: none where a rule did, or nothing came. */
  status: number | undefined;
};

const HIDDEN = '•••';
/** A token as an address holds one: letters of both cases among figures, with no words to read. */
const TOKEN = /^(?=(?:.*\d){2})(?=.*[a-z])(?=.*[A-Z]).{10,}$/;
const asText = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

/** Whether a part of a path names one thing, which is a value and no part of an endpoint. */
const namesOne = (part: string) => {
  const text = asText(part);
  return ONE.test(text) || TOKEN.test(text) || text.includes('@') || text.includes(HIDDEN);
};

/** Some things by what each of them is of, in the order they came. */
function grouped<T, K>(all: readonly T[], of: (one: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const one of all) {
    const held = groups.get(of(one));
    if (held) held.push(one);
    else groups.set(of(one), [one]);
  }
  return groups;
}

/** A path's pattern, each part that names one thing a parameter of its own name, and what those parts hold. */
function patternOf(pathname: string) {
  const ids: string[] = [];
  const path = pathname
    .split('/')
    .map((part) => {
      if (!namesOne(part)) return part;
      ids.push(part);
      return `{${idAt(ids.length - 1)}}`;
    })
    .join('/');
  return { path, ids };
}
const idAt = (at: number) => (at === 0 ? 'id' : `id${at + 1}`);

/** A request as an endpoint is read of it; none of a tunnel, a socket or what has no address. */
function readOf({ entry, detail }: Asked, clean: Clean): Read | undefined {
  const method = METHODS.find((m) => m === (entry.method ?? 'GET').toLowerCase());
  const { url = '', kind } = shownEntry(entry, clean);
  if (!method || kind === 'ws' || !URL.canParse(url)) return undefined;
  const { protocol, origin, pathname, searchParams } = new URL(url);
  if (!/^https?:$/.test(protocol)) return undefined;
  const answered = !entry.how || entry.how === 'delayed' || entry.how === 'sent';
  const query = [...searchParams].filter(([name]) => !clean(name).includes(HIDDEN));
  const status = answered && entry.status ? entry.status : undefined;
  return { method, origin, ...patternOf(pathname), query, detail, status };
}

/** What kind of value some words are, as an address or a form holds one. */
function worded(values: readonly string[]): Schema {
  const all = (as: RegExp) => values.every((v) => as.test(v));
  if (all(/^-?\d{1,15}$/)) return { type: 'integer' };
  if (all(/^-?\d{1,15}(?:\.\d+)?$/)) return { type: 'number' };
  return { type: all(/^(?:true|false)$/) ? 'boolean' : 'string' };
}

const isWhole = (v: unknown) =>
  isExact(v) ? /^-?\d+$/.test(JSON.stringify(v)) : Number.isInteger(v);

/** What some objects are as one: a key not all of them have is not required, and one that is a value itself is no key. */
function objectOf(objects: Record<string, unknown>[], clean: Clean): Schema {
  const named = new Map<string, unknown[]>();
  const others: unknown[] = [];
  for (const [key, value] of objects.flatMap((o) => Object.entries(o)))
    if (ONE.test(key) || clean(key) !== key) others.push(value);
    else if (named.has(key)) named.get(key)?.push(value);
    else named.set(key, [value]);
  const required = [...named].flatMap(([key, held]) =>
    held.length === objects.length ? [key] : [],
  );
  const properties = [...named].map(([key, held]) => [key, schemaOf(held, clean)] as const);
  return {
    type: 'object',
    ...(required.length > 0 && { required }),
    ...(properties.length > 0 && { properties: Object.fromEntries(properties) }),
    ...(others.length > 0 && { additionalProperties: schemaOf(others, clean) }),
  };
}

/** What some values are as one. */
function schemaOf(values: readonly unknown[], clean: Clean): Schema {
  const objects = values.filter(isObject);
  const lists = values.filter((v): v is unknown[] => Array.isArray(v));
  const numbers = values.filter((v) => typeof v === 'number' || isExact(v));
  const kinds: Schema[] = [
    ...(objects.length > 0 ? [objectOf(objects, clean)] : []),
    ...(lists.length > 0 ? [{ type: 'array' as const, items: schemaOf(lists.flat(), clean) }] : []),
    ...(numbers.length > 0
      ? [{ type: numbers.every(isWhole) ? ('integer' as const) : ('number' as const) }]
      : []),
    ...(['string', 'boolean'] as const).flatMap((type) =>
      values.some((v) => typeof v === type) ? [{ type }] : [],
    ),
  ];
  // said beside a type, which is what it adds null to: of more than one, beside the first
  const [first, ...rest] = kinds;
  const one = { ...first, ...(values.includes(null) && { nullable: true as const }) };
  return rest.length > 0 ? { oneOf: [one, ...rest] } : one;
}

/** What some bodies of one type are: of JSON and of a form what they hold, and any other a string. */
function bodyOf(type: string, bodies: readonly string[], clean: Clean): Schema {
  if (/^application\/x-www-form-urlencoded$/.test(type)) {
    const forms = bodies.map((body) => Object.fromEntries(new URLSearchParams(clean(body))));
    return forms.length > 0 ? objectOf(forms, clean) : { type: 'object' };
  }
  const json = bodies.flatMap((body) => exactJsonOf(body) ?? []);
  if (json.length > 0)
    return schemaOf(
      json.map(({ value }) => value),
      clean,
    );
  return /\bjson\b/.test(type) ? {} : { type: 'string' };
}

/** The bodies some requests sent or got, by their type: one with no type is what it reads as. */
function contentOf(
  bodies: { headers: Record<string, string> | undefined; body: string | undefined }[],
  clean: Clean,
): Content | undefined {
  const types = new Map<string, string[]>();
  for (const { headers = {}, body } of bodies) {
    const said = Object.entries(headers).find(([name]) => /^content-type$/i.test(name))?.[1];
    const type = said?.split(';')[0]?.trim().toLowerCase();
    if (!type && !body) continue;
    const key = type ?? (exactJsonOf(body) ? 'application/json' : 'text/plain');
    types.set(key, [...(types.get(key) ?? []), ...(body ? [body] : [])]);
  }
  if (types.size === 0) return undefined;
  return Object.fromEntries(
    [...types].map(([type, held]) => [type, { schema: bodyOf(type, held, clean) }]),
  );
}

/** How a request was signed in, by its scheme alone. */
const signedBy = (r: Read) => {
  const said = Object.entries(r.detail?.requestHeaders ?? {}).find(([name]) =>
    /^authorization$/i.test(name),
  );
  return /^(bearer|basic)\s/i.exec(said?.[1] ?? '')?.[1]?.toLowerCase();
};

function parametersOf(all: readonly Read[], clean: Clean): Parameter[] {
  const names = [...new Set(all.flatMap((r) => r.query.map(([name]) => name)))];
  return [
    ...(all[0]?.ids ?? []).map((_, at) => ({
      name: idAt(at),
      in: 'path' as const,
      required: true,
      schema: worded(all.map((r) => r.ids[at] ?? '')),
    })),
    ...names.map((name) => ({
      name: clean(name),
      in: 'query' as const,
      required: all.every((r) => r.query.some(([one]) => one === name)),
      schema: worded(
        all.flatMap((r) => r.query.flatMap(([one, value]) => (one === name ? [value] : []))),
      ),
    })),
  ];
}

/** One endpoint of all its requests. */
function operationOf(operationId: string, all: readonly Read[], clean: Clean): Operation {
  const parameters = parametersOf(all, clean);
  const sent = contentOf(
    all.flatMap(({ detail }) => {
      const body = detail && sentBody(detail);
      return body ? [{ headers: detail.requestHeaders, body }] : [];
    }),
    clean,
  );
  const answers = grouped(
    all.filter((r) => r.status !== undefined),
    (r) => r.status ?? 0,
  );
  const responses = [...answers].map(([status, held]) => {
    const empty = status === 204 || status === 304 || all[0]?.method === 'head';
    const content = empty
      ? undefined
      : contentOf(
          held.map((r) => ({ headers: r.detail?.responseHeaders, body: r.detail?.responseBody })),
          clean,
        );
    return [
      String(status),
      { description: STATUS_CODES[status] ?? String(status), ...(content && { content }) },
    ];
  });
  const signed = [...new Set(all.map(signedBy))];
  const schemes = signed.map((scheme) => (scheme ? { [scheme]: [] } : {}));
  return {
    operationId,
    ...(parameters.length > 0 && { parameters }),
    ...(sent && { requestBody: { content: sent } }),
    responses:
      responses.length > 0
        ? (Object.fromEntries(responses) as Operation['responses'])
        : { default: { description: 'No answer was seen' } },
    ...(signed.some((scheme) => scheme !== undefined) && { security: schemes }),
  };
}

/** A name for an operation that no other has, `getV1OrdersId`, as tools name what they make of one. */
function namer() {
  const taken = new Set<string>();
  return (method: string, path: string) => {
    const words = asText(path)
      .split(/[^A-Za-z0-9]+/)
      .filter((w) => w !== '');
    const name = method + words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
    let own = name;
    for (let n = 2; taken.has(own); n++) own = `${name}${n}`;
    taken.add(own);
    return own;
  };
}

/** The endpoints at one path, each method's, with the servers that have it where the file has more than one. */
function pathItemOf(
  path: string,
  here: readonly Read[],
  name: ReturnType<typeof namer>,
  several: boolean,
  clean: Clean,
): PathItem {
  const item: PathItem = several
    ? { servers: [...new Set(here.map((r) => r.origin))].map((url) => ({ url })) }
    : {};
  for (const [method, all] of grouped(here, (r) => r.method))
    item[method] = operationOf(name(method, path), all, clean);
  return item;
}

/**
 * The endpoints of some requests as an OpenAPI file holds them, each as its requests and the answers of its server were,
 * by types alone: no value of an address, a header or a body is in it. `held`: how many of the requests it is made of;
 * nothing where that is none.
 */
export function openApiOf(requests: readonly Asked[], clean: Clean) {
  const read = requests.flatMap((one) => readOf(one, clean) ?? []);
  if (read.length === 0) return undefined;
  const origins = [...new Set(read.map((r) => r.origin))];
  const name = namer();
  const items = [...grouped(read, (r) => r.path)].map(
    ([path, here]) => [path, pathItemOf(path, here, name, origins.length > 1, clean)] as const,
  );
  const schemes = [...new Set(read.flatMap((r) => signedBy(r) ?? []))];
  const document: OpenApi = {
    openapi: '3.0.3',
    info: {
      title: origins.map((origin) => new URL(origin).host).join(', '),
      version: '1',
      description: `Made from ${read.length === 1 ? '1 request' : `${read.length} requests`} as they were seen. It has the types of their values and none of the values.`,
    },
    servers: origins.map((url) => ({ url })),
    paths: Object.fromEntries(items),
    ...(schemes.length > 0 && {
      components: {
        securitySchemes: Object.fromEntries(
          schemes.map((scheme) => [scheme, { type: 'http' as const, scheme }]),
        ),
      },
    }),
  };
  const endpoints = new Set(read.map((r) => `${r.method} ${r.path}`)).size;
  return { document, endpoints, held: read.length };
}
