import type { InstallOptions } from './install.js';

/** The ones asked for: all on Return, as offered, and none on `n`; undefined when the answer names none of them. */
function picked<T>(answer: string, offered: T[]) {
  const words = answer
    .trim()
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  const [only = 'y'] = words;
  if (words.length < 2 && ['y', 'yes', 'all'].includes(only)) return offered;
  if (words.length === 1 && ['n', 'no'].includes(only)) return [];
  const chosen = words.map((w) => offered[Number(w) - 1]);
  return chosen.every(Boolean) ? (chosen as T[]) : undefined;
}

/** Which of the files a person wants changed, or the exit code where that ends the command: 0 for none of them. */
export async function choose<T>(
  offered: T[],
  named: (one: T) => string,
  o: Pick<InstallOptions, 'yes' | 'remove' | 'ask' | 'out' | 'err'>,
): Promise<T[] | number> {
  if (o.yes || offered.length === 0) return offered;
  if (!o.ask) {
    for (const one of offered) o.err(named(one));
    o.err('this is no terminal to ask at: --yes takes all of these');
    return 2;
  }
  offered.forEach((one, i) => o.out(`${i + 1}. ${named(one)}`));
  const verb = o.remove ? 'Remove from' : 'Add to';
  const answer = await o.ask(
    offered.length === 1 ? `${verb} it? [Y/n] ` : `${verb} all of these? [Y/n, or numbers] `,
  );
  const those = picked(answer, offered);
  if (!those) {
    o.err(`no such choice: ${answer}`);
    return 2;
  }
  if (those.length > 0) return those;
  o.out('Nothing was changed.');
  return 0;
}
