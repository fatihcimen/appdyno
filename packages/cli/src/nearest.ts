/** The edits from `a` to `b`: a letter put in, left out or changed, or two beside each other the wrong way round. */
function edits(a: string, b: string) {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const at = (r: number[], k: number) => r[k] ?? Number.POSITIVE_INFINITY;
      const swapped = a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      row.push(
        Math.min(
          at(last, j) + 1,
          at(row, j - 1) + 1,
          at(last, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1),
          swapped ? at(before, j - 2) + 1 : Number.POSITIVE_INFINITY,
        ),
      );
    }
    before = last;
    last = row;
  }
  return last[b.length] ?? Number.POSITIVE_INFINITY;
}

/** The command or flag `typed` was meant for: one a few letters off, else one that has it as a word of its name. */
export function nearest(typed: string, known: string[]) {
  const word = typed.toLowerCase().replaceAll('_', '-');
  const near = known
    .map((name) => ({ name, off: edits(word, name) }))
    .filter(({ name, off }) => off <= Math.floor(Math.min(word.length, name.length) / 3))
    .toSorted((a, b) => a.off - b.off)[0];
  return near?.name ?? known.find((name) => name.split('-').includes(word));
}

/** What is said of a flag a command does not have, `flag` as it was typed: the one that was meant, or all it has. */
export function noFlag(flag: string, known: string[]) {
  const meant = nearest(flag.replace(/^-+/, ''), known);
  if (meant) return `no ${flag} here. Did you mean --${meant}?`;
  return known.length > 0
    ? `no ${flag} here; flags: ${known.map((k) => `--${k}`).join(' ')}`
    : `no ${flag} here: this command takes no flags`;
}
