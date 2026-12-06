// What a release adds to the tools a client is offered, and takes from them, against the release before: read from the
// table of every tool in docs/reference/tools.md, which tools-table.test.ts holds to the tools' own schemas at each
// commit. A patch release adds nothing and takes nothing; a minor one takes nothing and requires no input more, so what
// a client sent to the one before still works. `.github/workflows/release.yml` runs it on a tag.
//   node packages/appdyno/scripts/catalog-diff.mjs [<tag>]      against that tag, else the newest release tag below this version
// Exits 1 where this version may not make the changes it makes, 2 where it cannot tell, a tag before it not found too.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

const repo = join(import.meta.dirname, '../../..');
const PAGE = 'docs/reference/tools.md';
/** A row of the table: `| `name` | what it does | inputs |`. */
const ROW = /^\| `([a-z_]+)` +\|[^|\n]*\| (.*?) *\|$/gm;
/** An input as the page writes it: bold where required, then the values it takes, or its default, which is marked. */
const INPUT = /^(\*\*)?`([^`]+)`(?:\*\*)?(?:: (.*))?$/;

/**
 * What a page's table of every tool says a client may send, each as a word: `tool`, `tool.input`, `tool.input=value`,
 * and `tool.input!` where the input is required. A lone value marked as the default is a default, and no value to send.
 * shortcut: the fields of a list's items (run_steps' steps, a mock's rules) are not in the table and not compared; read
 * the schemas at both tags when a release needs them.
 * @param {string} text
 */
export function catalogOf(text) {
  const start = text.indexOf('\n## Every tool\n');
  const end = text.indexOf('\n## ', start + 1);
  const table = start < 0 ? '' : text.slice(start, end < 0 ? undefined : end);
  return new Set(
    [...table.matchAll(ROW)].flatMap(([, tool = '', cell = '']) => [
      tool,
      ...(cell === '–' ? [] : cell.split(/; (?=\*\*`|`)/)).flatMap((part) => {
        const [, bold, name, said = ''] = INPUT.exec(part) ?? [];
        if (!name) return [`${tool}: ${part}`];
        const values = [...said.matchAll(/`([^`]*)`( \(default\))?/g)];
        const listed = values.length === 1 && values[0]?.[2] ? [] : values;
        return [
          `${tool}.${name}`,
          ...(bold ? [`${tool}.${name}!`] : []),
          ...listed.map((v) => `${tool}.${name}=${String(v[1])}`),
        ];
      }),
    ]),
  );
}

/**
 * What came and what went between two catalogs, and the inputs now required of a tool that was there, new ones too.
 * @param {Set<string>} before
 * @param {Set<string>} after
 */
export function changes(before, after) {
  const plain = (/** @type {string} */ w) => !w.endsWith('!');
  return {
    added: [...after].filter((w) => plain(w) && !before.has(w)),
    removed: [...before].filter((w) => plain(w) && !after.has(w)),
    required: [...after]
      // of a tool that was there: its callers send no input that came since
      .filter((w) => !plain(w) && !before.has(w) && before.has(w.slice(0, w.indexOf('.'))))
      .map((w) => w.slice(0, -1)),
  };
}

/** @param {string} v */
const partsOf = (v) => (/^(\d+)\.(\d+)\.(\d+)$/.exec(v) ?? []).slice(1).map(Number);

/**
 * What `version` may not change of the catalog of `previous`, by semantic versioning: a major release anything, a minor
 * one nothing a client relies on, a patch nothing at all.
 * @param {string} version
 * @param {string} previous
 * @param {ReturnType<typeof changes>} c
 */
export function refused(version, previous, c) {
  const [major, minor] = partsOf(version);
  const [wasMajor, wasMinor] = partsOf(previous);
  if (major !== wasMajor) return [];
  const breaking = [
    ...c.removed.map((w) => `takes ${w}`),
    ...c.required.map((w) => `requires ${w}`),
  ];
  return minor !== wasMinor ? breaking : [...breaking, ...c.added.map((w) => `adds ${w}`)];
}

/**
 * Tags whose release never published: what a client upgrades from is the release before them. A tag never moves, so
 * one whose run stopped stays, and its version with it.
 */
export const NEVER_PUBLISHED = new Set(['1.5.0']);

/**
 * The newest release below `version` among `tags` (`v1.2.3`), a release candidate's none, nor a tag never published.
 * @param {string} version
 * @param {string[]} tags
 */
export function previousOf(version, tags) {
  const key = (/** @type {string} */ v) => partsOf(v).reduce((n, p) => n * 10_000 + p, 0);
  return tags
    .map((t) => t.slice(1))
    .filter((v) => partsOf(v).length === 3 && key(v) < key(version) && !NEVER_PUBLISHED.has(v))
    .sort((a, b) => key(b) - key(a))[0];
}

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });

function main() {
  /** @type {unknown} */
  const pkg = JSON.parse(readFileSync(join(repo, 'packages/appdyno/package.json'), 'utf8'));
  const { version } = /** @type {{ version: string }} */ (pkg);
  const given = process.argv[2];
  const previous = given
    ? given.replace(/^v/, '')
    : previousOf(version, git('tag', '--list', 'v*').split('\n'));
  // a clone with no tags would pass by comparing nothing
  if (!previous) {
    console.error(`no release tag below ${version} here: fetch the tags, or name one`);
    return 2;
  }
  const before = catalogOf(git('show', `v${previous}:${PAGE}`));
  const after = catalogOf(readFileSync(join(repo, PAGE), 'utf8'));
  if (before.size === 0 || after.size === 0) {
    console.error(
      `${PAGE} has no table of every tool at v${previous} or here: nothing to compare by`,
    );
    return 2;
  }
  const c = changes(before, after);
  console.log(
    `${version} against ${previous}: ${c.added.length} added, ${c.removed.length} taken, ${c.required.length} now required`,
  );
  const no = refused(version, previous, c);
  for (const n of no) console.error(`${version} ${n}, which a release after ${previous} may not`);
  if (no.length) return 1;
  for (const [what, words] of Object.entries(c))
    for (const w of words) console.log(`  ${what} ${w}`);
  return 0;
}

if (realpathSync(process.argv[1] ?? '') === import.meta.filename) process.exitCode = main();
