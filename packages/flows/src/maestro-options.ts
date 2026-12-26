import type { FlowSelector, FlowStep } from './format.js';
import { flowString, literalOf, NoForm, wordsOf, type Scope } from './maestro-words.js';
import type { Y } from './maestro-yaml.js';

/** What a command is read with: the texts' scope, the app the flow is for, and that of the file the command is in. */
export type Cx = Scope & {
  app?: string | undefined;
  own?: string | undefined;
  /** A person's own word on a command: a comment above its step. */
  label: (text: string) => void;
};

/** An option Maestro itself would refuse. */
export const wrong = (what: string) => new NoForm(what);

/** A command's options, or a selector's: what was asked for is ticked off, so that one nobody read is never passed over. */
export class Options {
  private readonly entries: ReadonlyMap<string, Y>;
  private readonly read = new Set<string>();
  /** A value of its own where a command takes none. */
  private readonly stray: boolean = false;

  /** `short`: the option a bare word, or a list, stands for. */
  constructor(
    y: Y | undefined,
    readonly cx: Cx,
    short?: string,
  ) {
    if (!y || y.kind === 'none') this.entries = new Map();
    else if (y.kind === 'map') this.entries = y.entries;
    else if (short) this.entries = new Map([[short, y]]);
    else {
      this.entries = new Map();
      this.stray = true;
    }
  }

  has = (key: string) => {
    const y = this.entries.get(key);
    return y !== undefined && y.kind !== 'none';
  };

  at(key: string): Y | undefined {
    this.read.add(key);
    return this.has(key) ? this.entries.get(key) : undefined;
  }

  text(key: string): string | undefined {
    const y = this.at(key);
    if (!y) return undefined;
    if (y.kind !== 'word') throw wrong(`${key} is one text`);
    return wordsOf(y.text, this.cx);
  }

  needs(key: string): string {
    const text = this.text(key);
    if (text === undefined) throw wrong(`it has no ${key}`);
    return text;
  }

  flag(key: string): boolean | undefined {
    const text = this.text(key)?.toLowerCase();
    if (text === undefined || text === 'true' || text === 'false') return text && text === 'true';
    throw wrong(`${key} is true or false`);
  }

  number(key: string): number | undefined {
    const text = this.text(key);
    if (text === undefined) return undefined;
    const n = Number(text.replaceAll('_', ''));
    if (text.trim() === '' || !Number.isFinite(n)) throw wrong(`${key} is a number`);
    return n;
  }

  /** Options that say how, and not what: each is left out, and said. */
  leftOut(keys: string[], why: string) {
    const there = keys.filter((k) => {
      const y = this.at(k);
      return y && !(y.kind === 'word' && y.text === 'false');
    });
    if (there.length > 0) this.cx.say(`${there.join(', ')} left out: ${why}`);
  }

  /** What every command may have, then a refusal of an option that was not read. */
  done() {
    if (this.stray) throw wrong('it takes no value of its own');
    const label = this.at('label');
    if (label?.kind === 'word') this.cx.label(label.text);
    if (this.flag('optional'))
      this.cx.say('optional there: here it has to pass, so take the line out if it need not');
    const [unread] = [...this.entries.keys()].filter((k) => !this.read.has(k));
    if (unread !== undefined) throw new NoForm(`no option ${unread} is known to this import`);
  }
}

export type Args = FlowStep['args'];
export type Steps = FlowStep[];

export const step = (
  action: FlowStep['action'],
  args: Record<string, Args[string] | undefined> = {},
  selector?: FlowSelector,
): FlowStep => ({
  action,
  line: 0,
  ...(selector && { selector }),
  args: Object.fromEntries(
    Object.entries(args).filter((e): e is [string, Args[string]] => e[1] !== undefined),
  ),
  flags: [],
});

/** Options that name an element by another. */
const BY_ANOTHER = [
  ...['below', 'above', 'leftOf', 'rightOf', 'childOf'],
  ...['containsChild', 'containsDescendants'],
];
const BY_LOOKS = ['width', 'height', 'tolerance', 'traits', 'css'];
const STATES = ['enabled', 'checked', 'selected', 'focused'] as const;

export type Target = {
  selector: FlowSelector;
  /** The states it is to be in, which a step here checks before it. */
  states: [string, boolean][];
  /** Its text is a part of the label's by the pattern's own word. */
  part: boolean;
};

/** The element a command names. `gone`: for a check or a wait that passes where it is not. */
export function targetOf(o: Options, gone = false): Target {
  const another = BY_ANOTHER.find(o.has);
  if (another)
    throw new NoForm(
      `a selector names no element by another, as ${another} does`,
      'its own id or text, with index= where several have it',
    );
  const looks = BY_LOOKS.find(o.has);
  if (looks) throw new NoForm(`a selector has no ${looks}`, 'its id, text or role');
  if (o.has('point'))
    throw new NoForm(
      'a flow has no point in percents',
      'the id or text of what is there; or x= y= !coordinates, for one screen size',
    );
  const [id, text] = [o.text('id'), o.text('text')];
  const index = o.text('index');
  if (index !== undefined && !/^\d+$/.test(index))
    throw new NoForm(`index ${index} is no count from 0`, 'index= with a number, from 0');
  if (id === undefined && text === undefined)
    throw new NoForm('it names no text and no id', 'the id or text of the element');
  const literal = (read: string, what: 'text' | 'id') =>
    flowString(literalOf(read, what, o.cx.say, gone));
  return {
    selector: {
      ...(id !== undefined && { id: literal(id, 'id') }),
      ...(text !== undefined && { text: literal(text, 'text') }),
      ...(index !== undefined && { index: Number(index) }),
    },
    states: STATES.flatMap((s): [string, boolean][] => {
      const yes = o.flag(s);
      return yes === undefined ? [] : [[s, yes]];
    }),
    part: /^\.\*|\.\*$/.test(text ?? ''),
  };
}

/** A selector of its own, under a command's option. */
export function under(o: Options, key: string, gone = false): Target {
  const inner = new Options(o.at(key), o.cx, 'text');
  const target = targetOf(inner, gone);
  inner.done();
  return target;
}

export const checks = (
  { selector, states }: Target,
  more: Record<string, number | undefined> = {},
) =>
  states.map(([check, yes]) =>
    step('assert', { check, ...(!yes && { expect: false }), ...more }, selector),
  );

/** A step that acts on a target: one picked by its index is flagged, for a person to look at. */
export const act = (
  action: FlowStep['action'],
  target: Target,
  args: Record<string, Args[string] | undefined> = {},
): Steps => [
  ...checks(target),
  {
    ...step(action, args, target.selector),
    flags: target.selector.index === undefined ? [] : ['ambiguous'],
  },
];
