// The types a release published, held to what this one publishes: a program written against them still type-checks,
// which is what docs/reference/library.md promises of a minor release.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isInterfaceDeclaration, isTypeAliasDeclaration } from 'typescript/ast';
import { API, ModuleKind, ModuleResolutionKind, SymbolFlags } from 'typescript/sync';
import { checkAsStranger } from './stranger.mjs';

/** The name the earlier package is installed under, beside this one, in a stranger's project. */
export const WAS = 'appdyno-was';

/** Each entry point, by the file of its types. */
export const ENTRIES = { 'dist/index.d.ts': 'appdyno', 'dist/device.d.ts': 'appdyno/device' };

/** The export that maps each tool's name to its `args` and its `data`. */
const TOOLS = 'Tools';

/** The member that calls a tool by its name: what it answers is each tool's `data`, held by the checks of `TOOLS`. */
const CALL = 'tool';

/**
 * A folder of a package's types into `project`'s node_modules as `name`, with the entries the package has.
 * @param {string} project
 * @param {string} name
 * @param {string} types
 */
export function install(project, name, types) {
  const dir = join(project, 'node_modules', name);
  mkdirSync(dir, { recursive: true });
  cpSync(types, join(dir, 'dist'), { recursive: true });
  const exports = {
    '.': { types: './dist/index.d.ts' },
    './device': { types: './dist/device.d.ts' },
  };
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, type: 'module', exports }));
}

/**
 * Each export of an entry's types: its name, whether it is a value, how many type parameters it takes, for `TOOLS` the
 * names it maps, and whether it has a `CALL`.
 * @param {string} file
 */
function exportsOf(file) {
  // the compiler runs as a process of its own, which ends with this
  const api = new API();
  try {
    const program = api.createProgram([file], {
      noEmit: true,
      types: [],
      module: ModuleKind.NodeNext,
      moduleResolution: ModuleResolutionKind.NodeNext,
    });
    const { checker } = program.getProject();
    const source = program.getSourceFile(file);
    const module = source && checker.getSymbolAtLocation(source);
    if (!module) throw new Error(`${file} exports nothing`);
    return checker.getExportsOfModule(module).map((s) => {
      const real = s.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
      const declared = real.declarations
        .map((d) => d.resolve())
        .find((d) => d !== undefined && (isTypeAliasDeclaration(d) || isInterfaceDeclaration(d)));
      const type = checker.getDeclaredTypeOfSymbol(real);
      return {
        name: s.name,
        value: (real.flags & SymbolFlags.Value) !== 0,
        params: declared?.typeParameters?.length ?? 0,
        tools: s.name === TOOLS ? checker.getPropertiesOfType(type).map((p) => p.name) : undefined,
        calls: checker.getPropertyOfType(type, CALL) !== undefined,
      };
    });
  } finally {
    api.close();
  }
}

/**
 * The rule, as types. `Kept`: no key of the old is gone, and every value the old held the new holds, but for the
 * members the new adds: so a field is added only as optional, and a type only widened, as a union is by a value.
 * `Answered`, for what a tool answers: no key of the old is gone, and the old fits the new with each field made
 * optional, so a field may be added as required, as a reader that never asked for it is not changed by it. `Takes`: a
 * function takes every call the old one took. A generic is checked at `any`. A type's `CALL` is held by `Takes` and what
 * it answers by `Answered`, the rest of the type by `Kept`: held whole, it would hold each tool's answer to `Kept`.
 */
const RULE = `type Fits<O, N> = [O] extends [N] ? true : false;
type Added<O, N> = Exclude<keyof N, keyof O>;
type Members<O, N> = { [K in Added<O, N>]-?: N[K] extends (...a: never[]) => unknown ? K : never }[Added<O, N>];
type Kept<O, N> = [Exclude<keyof O, keyof N>] extends [never]
  ? Fits<O, [Members<O, N>] extends [never] ? N : Omit<N, Members<O, N>>>
  : false;
type Loose<T> = T extends (...a: never[]) => unknown ? T : T extends object ? { [K in keyof T]?: Loose<T[K]> } : T;
type Answered<O, N> = [Exclude<keyof O, keyof N>] extends [never] ? Fits<O, Loose<N>> : false;
type Takes<O, N> = O extends (...a: infer A) => unknown
  ? N extends (...a: infer B) => unknown ? Fits<A, B> : false
  : false;`;

/**
 * Each check of one export, with the name a failure is said by. `o` and `n` name the old and the new entry.
 * @param {ReturnType<typeof exportsOf>[number]} e
 * @param {string} o
 * @param {string} n
 * @returns {[string, string][]}
 */
function checksOf(e, o, n) {
  const [was, now] = [`${o}.${e.name}`, `${n}.${e.name}`];
  if (e.value) return [['', `Takes<typeof ${was}, typeof ${now}>`]];
  if (e.tools)
    return [
      ['', `[Exclude<keyof ${was}, keyof ${now}>] extends [never] ? true : false`],
      ...e.tools.flatMap(
        (t) =>
          /** @type {[string, string][]} */ ([
            [`.${t} args`, `Kept<${was}['${t}']['args'], ${now}['${t}']['args']>`],
            [`.${t} data`, `Answered<${was}['${t}']['data'], ${now}['${t}']['data']>`],
          ]),
      ),
    ];
  const args = e.params ? `<${Array(e.params).fill('any').join(', ')}>` : '';
  if (e.calls)
    return [
      ['', `Kept<Omit<${was}${args}, '${CALL}'>, Omit<${now}${args}, '${CALL}'>>`],
      [`.${CALL}`, `Takes<${was}${args}['${CALL}'], ${now}${args}['${CALL}']>`],
      [
        `.${CALL} answer`,
        `Answered<Awaited<ReturnType<${was}${args}['${CALL}']>>, Awaited<ReturnType<${now}${args}['${CALL}']>>>`,
      ],
    ];
  return [['', `Kept<${was}${args}, ${now}${args}>`]];
}

/**
 * What a program could not use as it did, of what the earlier package exported, as `entry name`: none where all is
 * kept. `project` has this package as `appdyno` and the earlier one as `WAS` in its node_modules.
 * @param {string} project
 * @param {Record<string, string>} entries each entry's specifier, by the file of its types
 */
export function notKept(project, entries = ENTRIES) {
  const head = [RULE];
  /** @type {string[]} */
  const checks = [];
  /** @type {string[]} */
  const named = [];
  for (const [n, [file, entry]] of Object.entries(entries).entries()) {
    head.push(`import type * as O${n} from '${WAS}${entry.slice('appdyno'.length)}';`);
    head.push(`import type * as N${n} from '${entry}';`);
    for (const e of exportsOf(join(project, 'node_modules', WAS, file)))
      for (const [part, check] of checksOf(e, `O${n}`, `N${n}`)) {
        checks.push(`export const c${checks.length}: ${check} = true;`);
        named.push(`${entry} ${e.name}${part}`);
      }
  }
  const lines = [...head.join('\n').split('\n'), ...checks];
  writeFileSync(join(project, 'kept.ts'), `${lines.join('\n')}\n`);
  try {
    checkAsStranger(project, ['kept.ts'], process.env, 'pipe');
    return [];
  } catch (e) {
    // with stdio piped and an encoding, what tsc said is a string
    const said = /** @type {{ stdout?: string }} */ (e).stdout ?? '';
    const first = lines.length - checks.length;
    const at = [...said.matchAll(/(?:^|\/)kept\.ts\((\d+),\d+\)/gm)].map(
      (m) => Number(m[1]) - 1 - first,
    );
    // an error outside the checks is none of them, as one in a type the package publishes
    if (!at.length || at.some((i) => named[i] === undefined))
      throw new Error(said || 'tsc failed', { cause: e });
    return [...new Set(at)].map((i) => String(named[i]));
  }
}
