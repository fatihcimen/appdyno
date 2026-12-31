import { takesRules, type Capture } from './network-capture.js';
import { toKeepBodies } from './network-kept.js';
import { STRICT_ON } from './network-set.js';

/**
 * A start that asks the capture that runs for one thing more, to keep headers and bodies: it goes on and keeps them. A
 * second start, which ended the app and lost what was seen, was the only way to what a server said.
 */
export const asksOnlyBodies = (
  now: Capture,
  asked: {
    way?: string | undefined;
    proxy?: string | undefined;
    strict?: boolean | undefined;
    bodies?: boolean | undefined;
    app?: string | undefined;
  },
) =>
  takesRules(now) &&
  asked.bodies === true &&
  !now.bodies &&
  (asked.way ?? now.via) === now.via &&
  asked.proxy === undefined &&
  asked.strict === undefined &&
  (asked.app ?? now.handle?.app) === now.handle?.app;

export const keepsFromHere = (via: string) =>
  `the capture by ${via} goes on, and keeps headers and bodies from here on: what came before has none`;

/** What a start by a way that restarts the app says of it. */
const STARTED: Partial<Record<string, (app: string) => string>> = {
  probe: (app) => `${app} was restarted with it`,
  trace: (app) =>
    `${app} was launched again under the recording; stop ends both and lists its requests, in about a minute`,
};
/** What a start says its capture will not do, before a read finds it out; `paths` says it of appdyno's proxy. */
const notThisWay = (via: string, bodies: boolean) => [
  ...(bodies || via === 'packets' || via === 'bytes'
    ? []
    : [`bodies are not kept, for a read by id, has, path, shape or diff: ${toKeepBodies(via)}`]),
  ...(via === 'dart'
    ? ["an action's answer does not name its requests this way: read with after lists them"]
    : []),
];

/** Which way a start took and why, where the call named none. */
export const takenAs = (via: string, why: string) => `capturing by ${via}, as ${why}: `;

/** What a start by a way of the device's own answers with; `why`: it was taken for the app, and not named. */
export const startedBy = (
  via: string,
  app: string,
  {
    strict,
    bodies,
    why,
  }: { strict?: boolean | undefined; bodies?: boolean | undefined; why?: string | undefined },
) => {
  // a reason that names the app says the rest of `it`
  const did = STARTED[via]?.(why?.startsWith(app) ? 'it' : app);
  const said = why
    ? `${takenAs(via, why)}${did ?? 'nothing was restarted'}`
    : `capturing by ${via}${did ? `: ${did}` : ''}`;
  return [`${said}${strict ? `; ${STRICT_ON}` : ''}`, ...notThisWay(via, bodies === true)].join(
    '\n',
  );
};
