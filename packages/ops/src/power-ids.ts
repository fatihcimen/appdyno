/** Android's power, emergency and erase controls, by the ids of their views. */

/**
 * A view's own id: the word characters after its last `:id/`, all to the end. Taken whole, and words looked for in it
 * after, as one pattern for both tries every way to split a long id when it does not end as it wants.
 */
const ownId = (id: string) => /:id\/(\w*)$/.exec(id)?.[1];

/**
 * A screen that is all power controls, by an id in any language: the power menu, and Settings' erase-all-data screen.
 * As `:id\/\w*(global_?actions|main_?clear|master_?clear)\w*$`.
 */
const SCREEN_WORDS = /global_?actions|main_?clear|master_?clear/;
export const screenId = (id: string) => SCREEN_WORDS.test(ownId(id) ?? '');

/**
 * A control by its id: the power menu's button in quick settings, and what powers off, restarts or calls for help, the
 * id that word alone or with words joined to it by `_` on either side. As
 * `:id\/(pm_lite|(\w+_)?(power_?(off|menu|button)|shut_?down|reboot|restart|emergency|sos)(_\w+)?)$`.
 */
const CONTROL_WORD = /power_?(?:off|menu|button)|shut_?down|reboot|restart|emergency|sos/g;
export const controlId = (id: string) => {
  const own = ownId(id);
  if (own === undefined) return false;
  if (own === 'pm_lite') return true;
  return [...own.matchAll(CONTROL_WORD)].some((m) => {
    const end = m.index + m[0].length;
    const before = m.index === 0 || (m.index >= 2 && own[m.index - 1] === '_');
    return before && (end === own.length || (own[end] === '_' && end + 1 < own.length));
  });
};
