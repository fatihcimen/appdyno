import type { MirrorSource } from './port.js';
import type { MirrorSessionOptions } from './session-options.js';
import { wordsOf, type MirrorState } from './state.js';
import type { ViewerOrder } from './viewer-wire.js';

/** What a session's viewer is told of its state: the words for it (`seen` as `wordsOf` has it), and the need that holds it. */
export function statusOrder(s: MirrorState, seen = false): ViewerOrder {
  const need = 'need' in s ? s.need : undefined;
  return {
    op: 'status',
    state: s.state,
    ...wordsOf(s, seen),
    ...(need && { need }),
  };
}

/**
 * What a session's viewer is told to show a stream with, as the session's options say: its title by the `routes` it
 * came by, its input and its look. `focus`: the keyboard is asked for, as at the first attach and no other.
 */
export function attachOrder(
  o: MirrorSessionOptions,
  source: MirrorSource,
  routes: string[],
  focus: boolean,
  zoom: number | undefined,
): ViewerOrder {
  return {
    op: 'attach',
    source,
    title: routes.includes('wifi') ? `${o.title} on Wi-Fi` : o.title,
    input: o.noInput ? false : o.inputOnClick ? 'click' : true,
    ...(o.look && { look: o.look }),
    focus: o.focus === true && focus,
    ...(zoom && { zoom }),
  };
}
