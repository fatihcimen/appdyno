import { home } from '../../i18n/home/index.ts';
import { repoFile } from '../../repo.ts';
import { DIED, FLOW, RECORDED, REPLAY } from '../../shop.ts';
import type { Lang } from '../../site.ts';
import type { Material } from './jobs.ts';

const lines = (path: string) => repoFile(path).split('\n');

/** A failed audit step, as the accessibility baseline guide shows one: its line and the one after it. */
const audit = () => {
  const guide = lines('docs/guides/accessibility-baseline.md');
  const at = guide.findIndex((line) => /^\S+\.flow:\d+: step \d+ failed: audit$/.test(line));
  if (at < 0) throw new Error('docs/guides/accessibility-baseline.md shows no failed audit step');
  return guide.slice(at, at + 2);
};

/** The first line of an accessibility audit, as the tools reference gives one. */
const auditFirst = () => {
  const said = /`(WCAG 2\.2 AA, this screen: [^`]+)`/.exec(
    repoFile('docs/reference/tools.md'),
  )?.[1];
  if (!said) throw new Error("docs/reference/tools.md gives no audit's first line");
  return said;
};

/** What the playground's jobs are made of, in a language: the run and the files are the same in both. */
export const materialOf = (lang: Lang): Material => ({
  recorded: RECORDED,
  died: DIED,
  cause: home[lang].loop.cause,
  fix: home[lang].loop.fix,
  flow: FLOW,
  replay: REPLAY,
  audit: audit(),
  auditFirst: auditFirst(),
});
