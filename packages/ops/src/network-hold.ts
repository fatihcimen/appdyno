import {
  heldOf,
  letGo,
  must,
  type HeldGo,
  type NetworkEntry,
  type NetworkHeld,
} from '@appdyno/core';
import { readCapture, takesRules, type Capture } from './network-capture.js';
import { editNames, edited, editsOf, type Edits } from './network-edit.js';
import type { Policy } from './policy.js';
import type { Session } from './session.js';
import { reply, ToolError } from './tool.js';
import { hintSaid } from './listed.js';

const HELD_HINT = 'capture_network read lists what is held, each by its id';

/** What a held request's line says beside it: which of it is held, and how long it stays so. */
const leftOf = (e: NetworkEntry, now: number) =>
  e.holding
    ? `its ${e.holding.at} held, ${Math.max(0, Math.round((Date.parse(e.holding.until) - now) / 1000))} s left`
    : '';

/** The requests a rule holds now, as an answer's lines: none where none is held. */
export function heldLines(entries: NetworkEntry[], now = Date.now()) {
  const held = entries.filter((e) => e.holding);
  if (held.length === 0) return [];
  return [
    `held: ${held.length} (${hintSaid('capture_network release with its id')} lets one go, edit changes it)`,
    ...held.map((e) => `  ${e.id ?? '?'} ${e.method ?? 'GET'} ${e.url ?? ''}: ${leftOf(e, now)}`),
  ];
}

/** The held requests as an answer's data has them: by id, what is held, and the seconds left. */
export const heldData = (entries: NetworkEntry[], now = Date.now()) =>
  entries.flatMap((e) =>
    e.holding && e.id !== undefined
      ? [
          {
            id: e.id,
            at: e.holding.at,
            method: e.method ?? 'GET',
            url: e.url ?? '',
            left: Math.max(0, Math.round((Date.parse(e.holding.until) - now) / 1000)),
          },
        ]
      : [],
  );

/** How a held request goes on with the edits made: each part that changed, whole, and what its line says of it. */
export function goWith(held: NetworkHeld, edits: Edits): HeldGo {
  const answer = held.phase === 'answer';
  const side = answer ? must(held.answer, 'its answer') : held.request;
  const made = edited(side, edits, answer);
  const names = editNames(edits);
  return {
    ...(made.method !== undefined && edits.method && { method: made.method }),
    ...(made.url !== undefined && made.url !== held.request.url && { url: made.url }),
    ...(edits.status !== undefined && { status: edits.status }),
    // those an edit names, and one that a body given anew takes with it
    ...(JSON.stringify(made.headers) !== JSON.stringify(side.headers) && { headers: made.headers }),
    ...(made.body !== undefined &&
      (edits.body !== undefined || edits.fields.length > 0) && {
        body: made.body,
      }),
    ...(edits.fail && { fail: edits.fail }),
    said: edits.fail
      ? `failed as it was let go: ${edits.fail}`
      : names.length > 0
        ? `let go with ${names.join(', ')} changed`
        : 'let go as it was',
  };
}

/**
 * Lets the held request of that id go, its request or its answer changed by `words`, or failed by `fail=`: from the held
 * file, which holds its real values, so that an agent's edit never needs one. What it answers is cleaned.
 */
export async function release(
  s: Session,
  policy: Policy,
  c: Capture | undefined,
  id: number | undefined,
  words: string[] | undefined,
  clean: (text: string) => string,
) {
  if (id === undefined)
    throw new ToolError('release needs id: a held request', 'INVALID_ARGUMENT', HELD_HINT);
  if (!c || !takesRules(c))
    throw new ToolError(
      "a request is held by a rule of the probe or appdyno's proxy, and neither captures here",
      'NOT_FOUND',
    );
  const e = must(await readCapture(s, c, true), 'the capture').entries.find((x) => x.id === id);
  if (!e) throw new ToolError(`no request ${id}`, 'NOT_FOUND', HELD_HINT);
  const dir = String(must(c.handle?.dir, "the capture's folder"));
  const held = e.holding && heldOf(dir, e.holding.key);
  if (!e.holding || !held)
    throw new ToolError(
      `request ${id} is not held${e.held ? `: ${clean(e.held)}` : ''}`,
      'NOT_FOUND',
      HELD_HINT,
    );
  const go = goWith(held, editsOf(policy, words));
  const taken = await letGo(dir, held.key, go);
  if (taken !== 'taken')
    throw new ToolError(
      taken === 'late'
        ? `request ${id} went on before this: at its time, or let go a moment before`
        : `request ${id} was not taken: its app may have ended`,
      'NOT_FOUND',
      HELD_HINT,
    );
  const t = `request ${id}, ${clean(`${e.method ?? 'GET'} ${e.url ?? ''}`)}: ${go.said}`;
  return reply(t, { done: t });
}
