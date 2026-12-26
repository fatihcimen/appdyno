import { execFileSync } from 'node:child_process';
import { ROOT } from './repo.ts';
import { langOf, type Lang } from './site.ts';

/**
 * When each page last changed, for the sitemap: the newest commit of what the page is made of. A search engine reads
 * the date only where it holds, so where git cannot say, as in a clone with no history, a page is given none.
 */

/** What begins a commit in the log below: a character no path has. */
const COMMIT = '\u0001';

/** The newest date of each file, from a log that lists each commit's date and its files, newest first. */
export const datesIn = (log: string) => {
  const dates = new Map<string, string>();
  for (const commit of log.split(COMMIT).slice(1)) {
    const [date = '', ...files] = commit.split('\n').filter(Boolean);
    for (const file of files) if (!dates.has(file)) dates.set(file, date);
  }
  return dates;
};

const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });

const history = () => {
  try {
    if (git('rev-parse', '--is-shallow-repository').trim() === 'true')
      return new Map<string, string>();
    return datesIn(
      git(
        'log',
        `--format=${COMMIT}%aI`,
        '--name-only',
        '--no-renames',
        '--',
        'docs',
        'site/src',
        '*.md',
      ),
    );
  } catch {
    return new Map<string, string>();
  }
};

/** What each page outside the docs is made of, by its path with no language, beside its words. */
const LANDING: Record<string, { words: string; files: string[] }> = {
  '/': { words: 'home', files: ['site/src/components/home/Home.astro', 'CHANGELOG'] },
  '/start/': {
    words: 'start',
    files: ['site/src/components/start/Start.astro', 'docs/guides/clients'],
  },
  '/playground/': {
    words: 'playground',
    files: ['site/src/components/playground/Playground.astro'],
  },
  '/mac/': { words: 'mac', files: ['site/src/components/mac/Mac.astro'] },
  '/benchmarks/': { words: 'benchmarks', files: ['README'] },
  '/changelog/': { words: 'changes', files: ['CHANGELOG'] },
};

/** The files a page is made of, from the repository's root. */
export const sourcesOf = (path: string): string[] => {
  const lang: Lang = langOf(path);
  const bare = path.replace(/^\/tr(?=\/)/, '');
  const inLanguage = (name: string) => `${name}${lang === 'tr' ? '.tr' : ''}.md`;
  if (bare === '/docs/') return [inLanguage('docs/README')];
  if (bare.startsWith('/docs/')) {
    const name = bare.slice(1, -1);
    return [inLanguage(name), inLanguage(`${name}/README`)];
  }
  const page = LANDING[bare];
  if (!page) throw new Error(`nothing says what ${path} is made of`);
  return [
    `site/src/i18n/${page.words}/${lang}.ts`,
    ...page.files.map((file) => (file.endsWith('.astro') ? file : inLanguage(file))),
  ];
};

let dates: Map<string, string> | undefined;

/** When a page last changed, or undefined where git has nothing on it. */
export const lastmodOf = (path: string) => {
  dates ??= history();
  return sourcesOf(path)
    .flatMap((file) => dates?.get(file) ?? [])
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .at(-1);
};
