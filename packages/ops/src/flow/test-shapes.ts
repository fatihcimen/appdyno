import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { writeWhole, type NetworkEntry } from '@appdyno/core';
import { jsonOf, type RunResult } from '@appdyno/flows';
import { z } from 'zod';
import type { ServerContext } from '../context.js';
import { networkAnswers } from '../network-answer.js';
import { isObject, ONE, shapePaths } from '../network-body.js';
import { captures, readCapture } from '../network-capture.js';
import { requestsFrom } from '../network-check.js';
import { captureDetail } from '../network-detail.js';
import { placeOf } from '../network-list.js';
import type { Policy } from '../policy.js';
import type { Session } from '../session.js';
import { ToolError } from '../tool.js';
import { inside, textInside } from '../writes.js';
import { projectRoot } from './prepare.js';
import type { ReplayOptions } from './runner.js';
import { byCodes } from './shard.js';
import { readsOf } from './shared.js';

/** Where a project keeps its flows' JSON answers' shapes, from its root: beside `test.json`, committed with them. */
export const NETWORK_BASELINE = '.appdyno/network-baseline.json';

/** The most lines a file's drift gives: the rest are counted. */
const MAX_DRIFT = 10;

/** Each endpoint by its key, with each path of its answers and the kinds found there: see `shapePaths`. */
const Shapes = z.record(z.string(), z.record(z.string(), z.string()));
type Shapes = z.infer<typeof Shapes>;

/** The file: each flow's endpoints, by the flow's path from the project's root. A field it does not know is refused. */
const NetworkBaseline = z
  .object({
    version: z.literal(1, 'version 1 is what this appdyno reads: a newer one wrote this'),
    flows: z.record(z.string(), Shapes).default({}),
  })
  .strict();
type NetworkBaseline = z.infer<typeof NetworkBaseline>;

/** What the file holds, as a refusal says it. */
const SHAPE =
  'it holds {"version": 1, "flows": {"flows/cart.flow": {"GET api.example.com/v1/cart": {"response.total": "number"}}}}, which a run with --update-baselines writes';

/**
 * An endpoint, as the list folds requests by it: its method, its host and its path with the names of its query, a part
 * of the path that names one thing written `{id}`, so that every order is one endpoint and not one an order.
 */
export const endpointOf = (e: NetworkEntry) => {
  const { host, path } = placeOf(e.url ?? '');
  const [parts = '', ...names] = path.split('?');
  const general = parts
    .split('/')
    .map((p) => (ONE.test(p) ? '{id}' : p))
    .join('/');
  return `${e.method ?? 'GET'} ${host}${[general, ...names].join('?')}`;
};

/**
 * An answer of the server's own as it came: ended, a 2xx, and none a rule made, changed, held or sent elsewhere; no
 * picture, whose body is not asked for.
 */
const served = (e: NetworkEntry) =>
  !!e.url &&
  !placeOf(e.url).image &&
  !e.inFlight &&
  !e.kind &&
  !e.error &&
  (e.how === undefined || e.how === 'delayed') &&
  (e.status ?? 0) >= 200 &&
  (e.status ?? 0) < 300;

/**
 * The shapes of the JSON answers the device's capture kept past the request `after`, the whole capture where none is
 * given, by endpoint: none where no capture runs or it keeps no bodies, as nothing is said of what was not seen.
 */
async function shapesSeen(
  ctx: ServerContext,
  s: Session,
  after: number | undefined,
): Promise<Shapes | undefined> {
  const c = captures.read(s.device.serial);
  const read = c?.handle && c.bodies ? await readCapture(s, c, true) : undefined;
  if (!read) return undefined;
  const ours = read.entries.filter((e) => (e.id ?? -1) > (after ?? -1) && served(e));
  if (ours.length === 0) return {};
  const { clean } = networkAnswers(ctx);
  const detail = captureDetail(s, c);
  const many = await detail.many(ours.flatMap((e) => (e.id === undefined ? [] : [e.id])));
  const bodies = new Map<string, unknown[]>();
  for (const e of ours) {
    const d = e.id === undefined ? undefined : many ? many.get(e.id) : await detail(e.id);
    // a body kept cut, past the capture's cap, is no JSON, and so is one that was never JSON
    const json = jsonOf(d?.responseBody);
    if (!json) continue;
    const key = clean(endpointOf(e));
    bodies.set(key, [...(bodies.get(key) ?? []), json.value]);
  }
  const seen: Shapes = {};
  for (const [key, values] of bodies) {
    // a key is the server's word, which may be a secret of the run's as well as a field's name
    const shape: Shapes[string] = {};
    for (const [path, kinds] of Object.entries(shapePaths(values, 'response')))
      shape[clean(path)] = kinds;
    seen[key] = shape;
  }
  return seen;
}

/** A path's kinds as a list: none where it is not there. */
const kindsOf = (kinds: string | undefined) => kinds?.split(' | ') ?? [];

/** Every kind of some paths' kinds, once each and in order, as `shapePaths` writes them. */
const union = (...kinds: (string | undefined)[]) =>
  [...new Set(kinds.flatMap((k) => kindsOf(k)))].sort().join(' | ');

/** The key a path ends in, where it ends in one: what is before it is the path of the object that holds it. */
const KEY_AT_END = /(?:\.[\w$-]+|\["(?:[^"\\]|\\.)*"\])$/;

/**
 * What a path held in a go's answers: its kinds, or `absent` where the object that holds it came without it. None
 * where that was not seen, under a list that came empty or a value that came `null`.
 */
function heldAt(seen: Shapes[string], path: string) {
  const key = KEY_AT_END.exec(path);
  const inObject = key && kindsOf(seen[path.slice(0, key.index)]).includes('object');
  return seen[path] ?? (inObject ? 'absent' : undefined);
}

/**
 * Where the answers of each endpoint the baseline knows differ from it, a line each: a path that now holds a kind the
 * baseline does not list, `absent` among them. A new endpoint or a new path is no change, and a path the go did not
 * see is not compared.
 */
export function driftOf(base: Shapes, now: Shapes) {
  const lines = Object.entries(now).flatMap(([endpoint, seen]) =>
    Object.entries(base[endpoint] ?? {}).flatMap(([path, was]) => {
      const is = heldAt(seen, path);
      return is === undefined || kindsOf(is).every((k) => kindsOf(was).includes(k))
        ? []
        : [`${endpoint}: ${path} was ${was}, now ${is}`];
    }),
  );
  return lines.length > MAX_DRIFT
    ? [...lines.slice(0, MAX_DRIFT), `${lines.length - MAX_DRIFT} more paths differ`]
    : lines;
}

/**
 * An endpoint as `--update-baselines` keeps it: each path with every kind it held, in this go and before, so that a
 * field that is sometimes `null` or not there is said once and not on every other run; a path the go did not see as
 * it was.
 */
function kept(was: Shapes[string] | undefined, seen: Shapes[string]) {
  const shape: Shapes[string] = { ...seen };
  for (const [path, kinds] of Object.entries(was ?? {}))
    shape[path] = union(kinds, heldAt(seen, path));
  return shape;
}

/** An object's keys in code-point order, as `localeCompare` would differ between two machines. */
const sorted = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => byCodes(a, b)));

/** The file as it is written: its flows, endpoints and paths in order, so a write with nothing new changes no byte. */
const baselineText = (b: NetworkBaseline) =>
  `${JSON.stringify(b, (key, v: unknown) => (key !== '' && isObject(v) ? sorted(v) : v), 2)}\n`;

/** The project's network baseline, read where `policy` reads: none where the project keeps none. */
function baselineOf(policy: Policy, path: string): NetworkBaseline | undefined {
  if (!existsSync(path)) return undefined;
  const text = textInside(policy, path);
  try {
    return NetworkBaseline.parse(JSON.parse(text));
  } catch (e) {
    throw new ToolError(
      `${path}: ${e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message}`,
      'INVALID_ARGUMENT',
      SHAPE,
    );
  }
}

/**
 * A go at a file whose project keeps a network baseline, `run` replaying it: the capture its steps start or find keeps
 * bodies, and once the go has ended, each JSON answer the server gave it is read for its shape, by endpoint. Where one
 * differs from the file's part of the baseline, that is a line of `drift`, a warning that fails nothing; with
 * `--update-baselines`, a go that passed writes what it saw there in place of comparing. A file of a project that keeps
 * none runs as it did, and a go no capture kept a JSON answer of is compared with nothing.
 */
export async function withShapes(
  ctx: ServerContext,
  s: Session,
  file: string,
  o: ReplayOptions,
  log: (line: string) => void,
  run: (o: ReplayOptions) => Promise<RunResult>,
): Promise<{ result: RunResult; drift?: string[] }> {
  const policy = readsOf(ctx, o);
  const root = projectRoot(dirname(resolve(file)));
  const path = join(root, NETWORK_BASELINE);
  const base = baselineOf(policy, path);
  if (!base) return { result: await run(o) };
  const update = ctx.options.updateBaselines === true;
  // refused before the first step, where the run may not write it
  if (update) inside(policy, path);
  // what the capture held before the go is not the go's; one the go itself starts is, whole
  const from = await requestsFrom(s).catch(() => undefined);
  const result = await run({ ...o, bodies: true });
  const seen = from && (await shapesSeen(ctx, s, from()).catch(() => undefined));
  const flow = relative(root, resolve(file)).split(sep).join('/');
  if (!seen || Object.keys(seen).length === 0) {
    if (update)
      log(
        `  ${NETWORK_BASELINE}: nothing of ${flow} written, as no capture kept a JSON answer of it: a mock or network step starts one`,
      );
    return { result };
  }
  if (!update) {
    const drift = driftOf(base.flows[flow] ?? {}, seen);
    return drift.length > 0 ? { result, drift } : { result };
  }
  // what a go that failed saw is no contract to keep
  if (!result.passed) return { result };
  const endpoints = { ...base.flows[flow] };
  for (const [endpoint, shape] of Object.entries(seen))
    endpoints[endpoint] = kept(endpoints[endpoint], shape);
  const text = baselineText({ version: 1, flows: { ...base.flows, [flow]: endpoints } });
  writeWhole(path, text, { mode: 0o644, durable: true });
  const n = Object.keys(seen).length;
  log(`  ${NETWORK_BASELINE}: ${n} endpoint${n === 1 ? '' : 's'} of ${flow} written`);
  return { result };
}
