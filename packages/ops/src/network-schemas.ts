import { MAX_COUNT } from '@appdyno/flows';
import { z } from 'zod';
import { VIA } from './network-capture.js';
import { ActionOut } from './schemas.js';
import { App } from './step-schemas.js';
import { MAX_RULES } from './network-rules.js';

const MAX_ENTRIES = 200;
const ACTIONS = [
  'paths',
  'start',
  'read',
  'stop',
  'mock',
  'throttle',
  'check',
  'release',
  'send',
] as const;

export const NetworkIn = z
  .object({
    action: z.enum(ACTIONS),
    via: z.enum(VIA).optional(),
    proxy: z.string().max(100).optional(),
    app: App,
    bodies: z.boolean().optional(),
    har: z.string().max(1_000).optional(),
    id: z.number().int().min(0).optional(),
    ids: z.array(z.number().int().min(0)).max(MAX_ENTRIES).optional(),
    path: z.string().max(300).optional(),
    shape: z.boolean().optional(),
    diff: z.number().int().min(0).optional(),
    after: z.number().int().min(0).optional(),
    contains: z.string().max(200).optional(),
    method: z.string().max(10).optional(),
    status: z.string().max(10).optional(),
    limit: z.number().int().min(1).max(MAX_ENTRIES).optional(),
    save: z.string().max(1_000).optional(),
    overwrite: z.boolean().optional(),
    rules: z
      .array(z.string().max(4_000))
      .max(MAX_RULES)
      .optional()
      .describe(
        "Each 'host/path* [method=] [query=] [regex=] [has=] [op=] [when=]' then 'status= body= (@file) type= header=', fail=offline|timeout|reset|dns|tls|stall|cut, to=host, hold or 'set=path=value|Name: value|request Name: value' (real answer changed), and delayMs= times= off. Replaces; [] clears; none lists",
      ),
    add: z.boolean().optional(),
    rule: z.string().optional(),
    has: z.string().max(1_000).optional(),
    edit: z
      .array(z.string())
      .optional()
      .describe(
        'release, send: what to change: method= url= path= query= body= status= fail= Name: value a.b=value',
      ),
    timeoutMs: z.number().int().min(0).max(60_000).optional(),
    absent: z.boolean().optional(),
    count: z.number().int().min(0).max(MAX_COUNT).optional(),
    from: z
      .string()
      .max(1_000)
      .optional()
      .describe('mock: rules made of answers: of a request by id, of a .har, or a .rules file'),
    unmatched: z
      .enum(['pass', 'fail'])
      .optional()
      .describe('mock: a request no rule takes: fail lets none out'),
    strict: z.boolean().optional().describe('a 5xx or failed request fails the action'),
    throttle: z
      .string()
      .max(100)
      .optional()
      .describe(
        "full, slow, edge, 3g, lte, offline, lossy, flaky, bytes/s down, 'delayMs= down= up= loss='",
      ),
  })
  .strict();

/** What each input is, as the list says it: what it goes with first, where that is not every action. */
export const NETWORK_WORDS = {
  action:
    'read: the list, or one whole by id; check: wait for a request, or for none; mock: by rules; release: a held request; send: one again by id, or new by edit url=, for real, from this Mac',
  via: "start: left out, the best way for the app, which paths marks; probe: restarts a debuggable app; proxy: appdyno's own or proxy host:port; dart: Flutter; trace: iPhone, read at stop; packets, bytes: Android, counts and no requests",
  proxy: "start via proxy: your own, host:port; none: appdyno's own",
  bodies: 'start, mock: probe and dart keep them, false none; proxy, trace: true keeps them',
  har: 'read, check: a HAR file, in place of the capture',
  id: "read, release, send: a request's, as read lists it",
  ids: 'read, save: only these',
  path: 'read id: a value of its body, data.items[0].id',
  shape: 'read id: keys and types of its bodies',
  diff: 'read id: what differs from this id',
  after: 'read, check: only past this id; without it, check may take an old one',
  contains: 'part of the address',
  method: 'GET, POST…',
  status:
    '404, 4xx, problem (all that went wrong: 4xx, 5xx, no answer, GraphQL errors), failed (no answer came)',
  limit: 'read: how many, 1 to 200, default 50; save is not cut',
  save: "read, stop: the .har to write: all that match, or id's alone",
  overwrite: 'save: replace an existing file',
  add: 'mock: beside the rules there',
  rule: 'mock: the id of the rule that rules replaces, or [] removes',
  has: "path=value or text: read looks in all of a request, check in its body; 'response: ', 'request: ' or 'header: Name=' before it, there alone",
  timeoutMs: 'check: up to 60000, default 5000',
  absent: 'check: none may come in that time',
  count: 'check: exactly this many in that time',
};

/** A request, or a count, as an answer's data holds it. */
const Entry = z.object({
  at: z.string().optional(),
  method: z.string().optional(),
  url: z.string().optional(),
  status: z.number().optional(),
  ms: z.number().optional(),
  direction: z.string().optional(),
  host: z.string().optional(),
  packets: z.number().optional(),
  bytes: z.number().optional(),
  body: z.boolean().optional(),
  error: z.string().optional(),
  code: z.number().int().optional(),
  id: z.number().int().optional(),
  how: z.string().optional(),
  made: z.boolean().optional(),
  unset: z.string().optional(),
  unasked: z.string().optional(),
  rule: z.string().optional(),
  to: z.string().optional(),
  inFlight: z.boolean().optional(),
  timings: z.record(z.string(), z.union([z.number(), z.boolean(), z.string()])).optional(),
  /** A WebSocket or a stream of server-sent events, its messages counted each way. */
  kind: z.enum(['ws', 'sse']).optional(),
  holding: z
    .object({ at: z.enum(['request', 'answer']), until: z.string(), key: z.string() })
    .optional(),
  held: z.string().optional(),
  again: z.number().int().optional(),
  proto: z.enum(['h1', 'h2']).optional(),
  messages: z
    .object({ in: z.number().int(), out: z.number().int(), lastAt: z.string().optional() })
    .optional(),
});

/** `foreground` and what else an action answers of its screen come where a capture's start restarted the app. */
export const NetworkOut = ActionOut.partial().extend({
  paths: z
    .array(
      z.object({
        via: z.string(),
        sees: z.string().optional(),
        refused: z.string().optional(),
        /** The way a start with no `via` takes for the app, and why. */
        best: z.string().optional(),
      }),
    )
    .optional(),
  entries: z.array(Entry).optional(),
  /** The requests that have started and not ended: `ms` is how long ago each began. */
  inFlight: z.array(Entry).optional(),
  dropped: z.number().int().optional(),
  source: z.string().optional(),
  bodies: z.string().optional(),
  note: z.string().optional(),
  /** What the app made that the capture cannot see, each kind counted. */
  unseen: z.record(z.string(), z.number().int()).optional(),
  saved: z.string().optional(),
  /** One request whole, as its lines. */
  detail: z.array(z.string()).optional(),
  rules: z
    .array(
      z.object({
        rule: z.string(),
        id: z.string(),
        hits: z.number().int(),
        /** Of a rule that changes what it takes, how many it changed whole, and why the others were not. */
        set: z.number().int().optional(),
        unset: z.array(z.string()).optional(),
        /** How many it would have taken but for what it asks of the body, which could not be read. */
        unasked: z.number().int().optional(),
        off: z.boolean().optional(),
      }),
    )
    .optional(),
  throttle: z.string().optional(),
  /** The rules a `from` made, each as its line. */
  added: z.array(z.string()).optional(),
  /** A person's window alone is told these: the whole capture counted, each host's, and the latest that went wrong. */
  counts: z
    .object({
      total: z.number().int(),
      failed: z.number().int(),
      hosts: z.record(z.string(), z.tuple([z.number().int(), z.number().int()])),
      /** Each endpoint's: how many, how many failed, and how long they took in ms, on average and at most. */
      endpoints: z
        .record(z.string(), z.tuple([z.number(), z.number(), z.number(), z.number()]))
        .optional(),
    })
    .optional(),
  failing: z.array(Entry).optional(),
  /** And a socket's or a stream's messages read by its id, in their parts: how many have the words, and were kept. */
  messages: z
    .array(
      z.object({
        at: z.string(),
        dir: z.enum(['in', 'out']),
        type: z.enum(['text', 'binary', 'event']),
        bytes: z.number().int(),
        text: z.string().optional(),
        event: z.string().optional(),
      }),
    )
    .optional(),
  matched: z.number().int().optional(),
  kept: z.number().int().optional(),
  /** The requests a rule holds now: what of each is held, and the seconds left before it goes on as it was. */
  held: z
    .array(
      z.object({
        id: z.number().int(),
        at: z.enum(['request', 'answer']),
        method: z.string(),
        url: z.string(),
        left: z.number().int(),
      }),
    )
    .optional(),
  /** Why a stop could not read the capture's log, apart from its note: never a list of none. */
  unread: z.string().optional(),
});
