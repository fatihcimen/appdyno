/** The first `>` at or after each place asked, the places asked in order: each part of the text is looked through once. */
const closing = (text: string) => {
  let from = Number.POSITIVE_INFINITY;
  let at = -1;
  return (q: number) => {
    if (q < from || (at >= 0 && q > at)) at = text.indexOf('>', (from = q));
    return at;
  };
};

const ID = /id="(\d+)"/y;
const REF = /ref="(\d+)"/y;
const DIGITS = /\d+/y;
const stuck = (re: RegExp, text: string, at: number) => {
  re.lastIndex = at;
  return re.exec(text);
};

/**
 * The first `<tag id="N" …>V` or `<tag ref="N"` of a row, as `<tag (?:id="(\d+)"[^>]*>(\d+)|ref="(\d+)")` finds it,
 * and with `inner` its tag between, as `<thread id="N" …><tid …>V`: [all, id, value, ref]. In one pass of the row: that
 * pattern is not, where many tags open with no `>` after them.
 */
export function tagIn(row: string, tag: string, inner?: string) {
  const open = `<${tag} `;
  const first = closing(row);
  const second = closing(row);
  for (let i = row.indexOf(open); i >= 0; i = row.indexOf(open, i + 1)) {
    const at = i + open.length;
    const id = stuck(ID, row, at);
    if (id) {
      let k = first(ID.lastIndex);
      if (k >= 0 && inner !== undefined)
        k = row.startsWith(`<${inner} `, k + 1) ? second(k + inner.length + 3) : -1;
      const value = k >= 0 ? stuck(DIGITS, row, k + 1) : null;
      if (value) return [row.slice(i, DIGITS.lastIndex), id[1], value[0], undefined] as const;
      continue;
    }
    const ref = stuck(REF, row, at);
    if (ref) return [row.slice(i, REF.lastIndex), undefined, undefined, ref[1]] as const;
  }
  return undefined;
}
