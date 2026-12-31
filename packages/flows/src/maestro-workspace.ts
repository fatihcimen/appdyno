import { relative, sep } from 'node:path';
import { nextStep } from '@appdyno/core';
import { FlowError } from './tokens.js';
import { plainOf, readConfig, type Y } from './maestro-yaml.js';

/** What a folder's `config.yaml` says of the flows in it. */
export type Workspace = {
  /** Whether Maestro runs a file of the folder as a test of its own. */
  runs: (path: string) => boolean;
  /** What the config says that no `.flow` holds, and what does it here. */
  said: string[];
};

export const CONFIGS = ['config.yaml', 'config.yml'];

/** A pattern of `flows:` as Maestro reads it, a glob where one star stays in its folder and two go under it. */
function globOf(pattern: string): RegExp {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern.charAt(i);
    if (c === '*' && pattern.charAt(i + 1) === '*') {
      out += '.*';
      i++;
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '{') out += '(?:';
    else if (c === '}') out += ')';
    else if (c === ',') out += '|';
    else out += c.replace(/[.+^$()|[\]\\]/, '\\$&');
  }
  try {
    return new RegExp(`^${out}$`);
  } catch {
    // braces that are not closed fit no file
    return /^(?!)/;
  }
}

const wordsAt = (y: Y | undefined): string[] =>
  y?.kind === 'word'
    ? [y.text]
    : y?.kind === 'list'
      ? y.items.flatMap((x) => (x.kind === 'word' ? [x.text] : []))
      : [];

const EMPTY: Y = { kind: 'none', line: 0 };

/** Keys of a cloud's, or that say what a run does anyway. */
const NOT_OURS = ['baselineBranch', 'notifications', 'disableRetries', 'testOutputDir'];

function sayings(config: Map<string, Y>): string[] {
  const said: string[] = [];
  const [include, exclude] = [
    wordsAt(config.get('includeTags')),
    wordsAt(config.get('excludeTags')),
  ];
  // a tag to leave out is the command's alone
  const tagged = `appdyno test ${[...include.map((t) => `--tag ${t}`), ...exclude.map((t) => `--exclude-tag ${t}`)].join(' ')}`;
  if (include.length + exclude.length > 0)
    said.push(
      `its tags are the run's: ${exclude.length > 0 ? tagged : nextStep('run_flow', { action: 'test', tags: include }, tagged)}`,
    );
  if (config.has('executionOrder'))
    said.push('executionOrder: appdyno test runs a folder in the order of its names, all of it');
  const platforms = JSON.stringify(plainOf(config.get('platform') ?? EMPTY));
  if (platforms.includes('"disableAnimations":true'))
    said.push('disableAnimations: setting animations off, in a _setup.flow of the folder');
  const others = NOT_OURS.filter((k) => config.has(k));
  if (others.length > 0) said.push(`${others.join(', ')}: left out, no flow holds them`);
  return said;
}

/** The workspace a folder is by its config's text; with none, Maestro runs the files right in it. */
export function workspaceOf(folder: string, text: string | undefined): Workspace {
  let config: Map<string, Y> | undefined;
  const said: string[] = [];
  try {
    config = text === undefined ? undefined : readConfig(text);
  } catch (e) {
    if (!(e instanceof FlowError)) throw e;
    said.push(`it was not read: ${e.message}`);
  }
  const patterns = wordsAt(config?.get('flows'));
  const all = patterns.length > 0 ? patterns : ['*'];
  const takes = all.filter((p) => !p.startsWith('!')).map(globOf);
  const leaves = all.filter((p) => p.startsWith('!')).map((p) => globOf(p.slice(1)));
  return {
    runs: (path) => {
      const name = relative(folder, path).split(sep).join('/');
      return takes.some((g) => g.test(name)) && !leaves.some((g) => g.test(name));
    },
    said: [...said, ...(config ? sayings(config) : [])],
  };
}
