/** How long the page takes to scroll to the receipt, in ms: its first line is seen to print. */
const ARRIVE = 500;
/** A call prints in a quarter of the time it took, held between these; a line of no call in the shortest. */
const FASTER = 4;
const LEAST = 110;
const MOST = 700;
/** What the last line's own appearing may take. */
const AFTER = 600;

/**
 * When each line of the receipt prints, in ms from the press, for papers of lines that each say how long their call
 * took, or 0; and when the whole is done.
 */
export function printed(papers: readonly (readonly number[])[]) {
  let now = ARRIVE;
  const at = papers.map((lines) =>
    lines.map((ms) => {
      now += Math.min(MOST, Math.max(LEAST, ms / FASTER));
      return Math.round(now);
    }),
  );
  return { at, end: Math.round(now) + AFTER };
}
