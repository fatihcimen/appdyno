import { nextStep } from '@appdyno/core';
import { STRICT_ON } from './network-set.js';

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
    : [
        `bodies are not kept: stop, then ${nextStep('capture_network', { action: 'start', bodies: true })}, to read them or to use has, path, shape and diff`,
      ]),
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
