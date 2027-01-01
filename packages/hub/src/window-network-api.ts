import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { stateDir, type ViewerControl } from '@appdyno/core';
import { openApiOf, type Asked } from '@appdyno/ops';
import { AT_ONCE, type Wholes } from './window-network-cells.js';
import { moveFile, stampNow } from './window-network-save.js';

/** The most requests read for one file: all the bodies of an endpoint are held while its types are found. */
const MOST = 1_000;
export const API_MANY = 'At most 1,000 requests can be saved as OpenAPI together';
export const API_NONE = 'An OpenAPI file can hold none of these requests';

/** What a save says: how many endpoints it holds, and how many of the requests asked for are in none of them. */
const said = (endpoints: number, left: number) =>
  [
    `OpenAPI saved: ${endpoints} endpoint${endpoints === 1 ? '' : 's'}`,
    ...(left > 0 ? [`Requests left out: ${left}`] : []),
  ].join('. ');

/** The control that saves the endpoints of some requests, in the file a person chose, or on the Desktop where none. */
export const apiControls = (
  answer: (m: Record<string, unknown>) => void,
  wholes: Wholes,
  clean: (text: string) => string,
) => ({
  networkApi: async ({ ids, file }: ViewerControl<'networkApi'>) => {
    if (ids.length > MOST) {
      answer({ ok: false, text: API_MANY });
      return;
    }
    const requests: Asked[] = [];
    for (let at = 0; at < ids.length; at += AT_ONCE)
      requests.push(...(await wholes(ids.slice(at, at + AT_ONCE))).values());
    const made = openApiOf(
      requests.filter(({ entry }) => !entry.inFlight),
      clean,
    );
    if (!made) {
      answer({ ok: false, text: API_NONE });
      return;
    }
    const name = `appdyno openapi ${stampNow()}.json`;
    const exports = join(stateDir(), 'exports');
    const desktop = join(homedir(), 'Desktop');
    for (const folder of file === undefined ? [exports, desktop] : [exports])
      mkdirSync(folder, { recursive: true });
    const to = file ?? join(desktop, name);
    // whole beside this Mac's own files first, so that a file it goes over is never left half written
    writeFileSync(join(exports, name), `${JSON.stringify(made.document, null, 2)}\n`);
    moveFile(join(exports, name), to);
    answer({ ok: true, text: said(made.endpoints, ids.length - made.held), file: to });
  },
});
