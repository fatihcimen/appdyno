/** A criterion's number as its guideline and its place in it: `1.4.10` is `1.4` and 10. */
const split = (sc: string) => {
  const at = sc.lastIndexOf('.');
  return { guideline: sc.slice(0, at), n: Number(sc.slice(at + 1)) };
};

/** Numbers in order as runs: 1 2 3 5 is `1-3,5`. */
function runs(ns: number[]) {
  const out: string[] = [];
  for (let i = 0; i < ns.length;) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === (ns[j] ?? 0) + 1) j++;
    out.push(j > i ? `${String(ns[i])}-${String(ns[j])}` : String(ns[i]));
    i = j + 1;
  }
  return out.join(',');
}

/**
 * The criteria not tested, by guideline: `1.3.2-5 1.4.1-2,4`. `x.y.*` is every criterion of that guideline the
 * standard counts, where it counts more than one; `counted`: those criteria, in WCAG's order.
 */
export function compressCriteria(untested: readonly string[], counted: readonly string[]) {
  const left = new Set(untested);
  const guidelines = new Map<string, { all: number[]; left: number[] }>();
  for (const sc of counted) {
    const { guideline, n } = split(sc);
    const g = guidelines.get(guideline) ?? { all: [], left: [] };
    g.all.push(n);
    if (left.has(sc)) g.left.push(n);
    guidelines.set(guideline, g);
  }
  return [...guidelines]
    .filter(([, g]) => g.left.length > 0)
    .map(([guideline, g]) =>
      g.all.length > 1 && g.left.length === g.all.length
        ? `${guideline}.*`
        : `${guideline}.${runs(g.left)}`,
    )
    .join(' ');
}

/** The other way: every criterion a compressed list names, as `compressCriteria` wrote it. */
export function expandCriteria(text: string, counted: readonly string[]) {
  return text
    .split(' ')
    .filter(Boolean)
    .flatMap((part) => {
      const at = part.lastIndexOf('.');
      const guideline = part.slice(0, at);
      const rest = part.slice(at + 1);
      if (rest === '*') return counted.filter((sc) => split(sc).guideline === guideline);
      return rest.split(',').flatMap((r) => {
        const [a = 0, b = a] = r.split('-').map(Number);
        return Array.from({ length: b - a + 1 }, (_, k) => `${guideline}.${a + k}`);
      });
    });
}
