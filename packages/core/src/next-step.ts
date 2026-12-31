import { callsTools } from './call.js';

/** A word of a command as a shell takes it whole: in quotes where the shell would split it or read more in it. */
export const shellWord = (word: string) =>
  /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`;

/** A value whoever reads it is to fill in, `<id>` or `NAME=…`: no shell takes it as it is, quoted or not. */
const TO_FILL_IN = /^(?:<[\w .-]+>|\w+=…)$/;

/**
 * The arguments a tool is told first, as bare words of its command and of a call in words: `record_session video start`.
 * Every other tool's is its action.
 */
const LEADING: Partial<Record<string, readonly string[]>> = {
  record_session: ['kind', 'action'],
  check_screen: ['check'],
  measure_performance: ['metric'],
  set_device: ['name'],
};

/** A tool's or an argument's name as the command line writes it. */
export const dashed = (key: string) =>
  key.replaceAll('_', '-').replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

const word = (value: unknown) => {
  const said = typeof value === 'string' ? value : JSON.stringify(value);
  return TO_FILL_IN.test(said) ? said : shellWord(said);
};

/** An argument as the command line takes it: one that is on by its name alone, and each value of a flow by itself. */
const flag = (key: string, value: unknown) =>
  value === true
    ? `--${dashed(key)}`
    : key === 'params' && Array.isArray(value)
      ? value.map((v) => `--param ${word(v)}`).join(' ')
      : `--${dashed(key)} ${word(value)}`;

/** The same in a call, as a client writes it. */
const given = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map((x) => JSON.stringify(x)).join(', ')}]`
    : typeof value === 'string' && TO_FILL_IN.test(value)
      ? value
      : JSON.stringify(value);

const listed = (args: [string, unknown][]) => args.map(([k, v]) => `${k}: ${given(v)}`).join(', ');

/**
 * A next step in the words of whoever asked: the tool's call with its arguments for an agent, which may have no shell,
 * and the command for a person at a terminal. `command` is the shorter one they type, where there is one.
 */
export function nextStep(tool: string, args: Record<string, unknown> = {}, command?: string) {
  const leading = LEADING[tool] ?? ['action'];
  const first = leading.flatMap((k) => (args[k] === undefined ? [] : [args[k] as string]));
  const rest = Object.entries(args).filter(([k, v]) => !leading.includes(k) && v !== undefined);
  if (callsTools())
    return `${[tool, ...first].join(' ')}${rest.length > 0 ? ` with ${listed(rest)}` : ''}`;
  if (command) return command;
  // a flow's file is a word of its own there, as a person types it
  const words = rest.map(([k, v]) => (tool === 'run_flow' && k === 'file' ? word(v) : flag(k, v)));
  return ['appdyno', dashed(tool), ...first, ...words].join(' ');
}

/** Arguments by themselves, as whoever asked gives them: `overwrite: true`, or `--overwrite`. */
export const asArgs = (args: Record<string, unknown>) =>
  callsTools()
    ? listed(Object.entries(args))
    : Object.entries(args)
        .map(([k, v]) => flag(k, v))
        .join(' ');

/** What the call just refused lacked: the arguments to call again with, or the flags to run the command again with. */
export const again = (args: Record<string, unknown>) =>
  `${callsTools() ? 'call again' : 'run it again'} with ${asArgs(args)}`;

/**
 * A hint worded by the tools' names, as a person at a terminal reads it: each tool as its command, and the arguments it
 * is said with as flags. `tools`: each tool's arguments.
 */
export function asCommands(said: string, tools: ReadonlyMap<string, readonly string[]>) {
  const names = [...tools.keys()].join('|');
  const all = new Set([...tools.values()].flat());
  const flagged = said.replace(
    /(?<![\w-])([a-z]\w*)(?:: ?|=)(true|false|"[^"]*"|\d+|(?<==)\w+)(?![\w.=])/g,
    (whole, key: string, value: string) =>
      all.has(key)
        ? flag(key, value === 'true' ? true : value.startsWith('"') ? value.slice(1, -1) : value)
        : whole,
  );
  // a tool, then what it is said with, up to where its clause ends
  return flagged.replace(
    new RegExp(`(?<![\\w-])(${names})(?![\\w-])((?:(?!\\b(?:${names})\\b)[^;:.,])*)`, 'g'),
    (_, tool: string, rest: string) => {
      const own = tools.get(tool) ?? [];
      return `appdyno ${dashed(tool)}${rest.replace(
        / (?:with|and) ([a-z]\w*)(?![\w-])/g,
        (w, key: string) => (own.includes(key) ? ` --${dashed(key)}` : w),
      )}`;
    },
  );
}
