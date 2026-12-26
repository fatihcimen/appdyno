import { PLATFORMS, type Only } from './format.js';
import { WithLines } from './maestro-body.js';
import { step, wrong, type Options, type Steps } from './maestro-options.js';
import { flowString, NoForm, wordsOf } from './maestro-words.js';

/** The app a command is for, where it is another than the flow's. */
export function appOf(o: Options): string | undefined {
  const named = o.text('appId') ?? o.text('url') ?? o.cx.own;
  const app = named === undefined ? undefined : flowString(named);
  return app === o.cx.app ? undefined : app;
}

type Argument = { name: string; value: string; flag: boolean };

/** A launch's argument, as Maestro hands it to an app of each platform. */
const ARGUMENT: Record<Only, (a: Argument) => string[]> = {
  ios: ({ name, value, flag }) => [flag || name.startsWith('-') ? name : `-${name}`, value],
  android: ({ name, value }) => [`${name}=${value}`],
};

function launchArguments(o: Options): Argument[] | undefined {
  const given = o.at('arguments');
  if (!given) return undefined;
  if (given.kind !== 'map') throw wrong('arguments are names with values');
  if (given.entries.size === 0) return undefined;
  return [...given.entries].map(([name, y]) => {
    if (y.kind !== 'word') throw wrong(`the argument ${name} is one value`);
    if (typeof y.value !== 'string')
      o.cx.say(
        "a number or a true or false reaches an Android app's intent as a string: read it with getStringExtra",
      );
    return { name, value: flowString(wordsOf(y.text, o.cx)), flag: typeof y.value === 'boolean' };
  });
}

/** Whether a launch denies the app a permission: one granted or unset is the app's to ask for here. */
function denies(o: Options) {
  const y = o.at('permissions');
  const asked = y?.kind === 'map' ? [...y.entries.values()] : [];
  return asked.some((v) => !(v.kind === 'word' && ['allow', 'unset'].includes(v.text)));
}

/** `launchApp`: the app ended or emptied first, as Maestro does unless told not to, then started. */
export function launch(o: Options): Steps {
  const app = appOf(o);
  const denied = denies(o);
  const steps: Steps = [];
  if (o.flag('clearKeychain')) steps.push(step('setting', { name: 'keychain', value: 'reset' }));
  const stops = o.flag('stopApp') ?? true;
  if (o.flag('clearState')) steps.push(step('clear', { app }));
  else if (stops) steps.push(step('stop', { app }));
  const args = launchArguments(o);
  if (args && !stops) o.cx.say('a launch with arguments starts the app anew here');
  if (args)
    steps.push(
      ...PLATFORMS.map((only) => ({
        ...step('launch', { app, arg: args.flatMap(ARGUMENT[only]) }),
        only,
      })),
    );
  else steps.push(step('launch', { app }));
  if (!denied) return steps;
  const e = new NoForm(
    'a flow denies no permission before a launch',
    'the lines below, with alert deny where the app asks, or manage_app revoke before the run',
  );
  throw new WithLines(
    e,
    steps.map((off) => ({ off, only: off.only })),
  );
}
