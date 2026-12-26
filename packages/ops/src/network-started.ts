/** What a start by a way that restarts the app says of it. */
const STARTED: Partial<Record<string, (app: string) => string>> = {
  probe: (app) => `: ${app} was restarted with it`,
  trace: (app) =>
    `: ${app} was launched again under the recording; stop ends both and lists its requests, in about a minute`,
};
/** What a start says its capture will not do, before a read finds it out; `paths` says it of appdyno's proxy. */
const notThisWay = (via: string, bodies: boolean) => [
  ...(bodies || via === 'packets' || via === 'bytes'
    ? []
    : [
        'bodies are not kept: stop, then start with bodies: true, to read them or to use has, path, shape and diff',
      ]),
  ...(via === 'dart'
    ? ["an action's answer does not name its requests this way: read with after lists them"]
    : []),
];

/** What a start by a way of the device's own answers with. */
export const startedBy = (via: string, app: string, strict: string, bodies: boolean) =>
  [`capturing by ${via}${STARTED[via]?.(app) ?? ''}${strict}`, ...notThisWay(via, bodies)].join(
    '\n',
  );
